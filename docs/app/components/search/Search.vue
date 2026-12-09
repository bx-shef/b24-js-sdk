<script setup lang="ts">
import type { ContentNavigationItem } from '@nuxt/content'
import { watchDebounced } from '@vueuse/core'
import { withSearchMorphology } from '@bxshefby/b24ui-nuxt/utils/content-search'

defineProps<{
  navigation?: ContentNavigationItem[]
}>()

// Индекс поиска — SQLite (wasm) и выгрузка всей документации, около 1,6 МБ до сжатия. Он грузится при первом
// открытии поиска, а не на каждой странице (как в b24-ui). Окно поиска смонтировано заранее (#95), поэтому
// набранное до загрузки индекса не теряется: результаты приходят, когда индекс готов.
const { status, search: searchIndex, init } = useSearchCollection('docs', {
  immediate: false,
  ignoredTags: ['style']
})
// Поиск по-русски (#231): индекс ищет точную форму слова и требует все слова, поэтому «сделок» не находил «сделки».
// Обёртка из b24-ui ищет по основе слова, сводит «е» и «ё», отбрасывает предлоги и показывает частичные совпадения.
const morphology = withSearchMorphology(searchIndex)
// Обёртка делает отдельный запрос к индексу на каждое слово и вариант «ё», без предела: вставленный длинный текст
// подвешивает вкладку (ревью #242). До предела в самой b24-ui режем запрос здесь: 10 слов и 200 знаков с запасом
// покрывают любой осмысленный поиск по документации.
const MAX_QUERY_WORDS = 10
const MAX_QUERY_LENGTH = 200
const search: typeof morphology = (query, options) =>
  morphology(query.trim().split(/\s+/).slice(0, MAX_QUERY_WORDS).join(' ').slice(0, MAX_QUERY_LENGTH), options)
const { open } = useContentSearch()
watch(open, (value) => {
  if (value && status.value === 'idle') init()
}, { immediate: true })

const { links, groups, searchTerm } = useSearch()

// Подсказка с клавишей своей платформы: на Mac поиск открывает ⌘ K, а не Ctrl K
const placeholder = ref('Поиск по документации — Ctrl K')
onMounted(() => {
  if (/Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)) {
    placeholder.value = 'Поиск по документации — ⌘ K'
  }
})
const { track } = useAnalytics()

watchDebounced(searchTerm, (term) => {
  if (term) {
    // Сам запрос — свободный ввод, в Метрику не уходит: только длина.
    track('Search Performed', { length: term.length })
  }
}, { debounce: 500 })
</script>

<template>
  <!-- Окно поиска смонтировано заранее (#95): иначе оно подгружалось при первом Ctrl K, и набранные сразу буквы
       терялись. Предзагрузка одного кода не помогает — окно всё равно открывается через несколько асинхронных шагов.
       Цена — около 900 скрытых элементов на странице (замер 28.11). -->
  <B24ContentSearch
    v-model:search-term="searchTerm"
    :links="links"
    :search="search"
    :search-status="status"
    :groups="groups"
    :navigation="navigation"
    :color-mode="false"
    :fuse="{ resultLimit: 30 }"
    :unmount-on-hide="false"
    :placeholder="placeholder"
  />
</template>
