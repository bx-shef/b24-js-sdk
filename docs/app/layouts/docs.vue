<script setup lang="ts">
import type { ContentNavigationItem } from '@nuxt/content'
import { useFilter } from '@bxshefby/b24ui-nuxt/composables'

const navigation = inject<Ref<ContentNavigationItem[]>>('navigation')
const { sectionLinks } = useHeader()

const route = useRoute()
const { scoreItem } = useFilter()

// region Navigation ////
const { contentNavigationByCategory } = useNavigation(navigation!)
// Фильтр — по страницам внутри групп; пустые группы прячем (как у b24-ui)
const filteredNavigation = computed(() => {
  if (!cleanedSearchTerm.value) {
    return contentNavigationByCategory.value
  }
  return contentNavigationByCategory.value
    .map(group => ({
      ...group,
      children: group.children?.filter(child => scoreItem(child, cleanedSearchTerm.value, ['title', 'description']) !== null)
    }))
    .filter(group => group.children?.length)
})
// endregion ////

// region Search ////
const searchTerm = ref('')
const isSearchActive = computed(() => route.path.startsWith('/docs/components'))
const isPanelCollapsed = ref(false)
const navigationKey = computed(() => `${route.path}-${searchTerm.value ? 'filtered' : 'unfiltered'}`)
const cleanedSearchTerm = computed(() => {
  return searchTerm.value
    .replace(/^B24(?=[A-Z])/, '')
    .replace(/^b24-/, '')
})

watch(() => route.path, () => {
  if (!isSearchActive.value) {
    searchTerm.value = ''
    isPanelCollapsed.value = false
  }
})

const input = useTemplateRef('input')
// endregion ////

// region Shortcuts ////
defineShortcuts({
  '/': {
    usingInput: false,
    handler: () => {
      input?.value?.inputRef?.focus()
    }
  }
})
// endregion ////
</script>

<template>
  <B24Main>
    <B24Container class="px-0 sm:px-0">
      <B24Page class="lg:gap-4">
        <template #left>
          <B24PageAside class="scrollbar-thin scrollbar-transparent border-(--ui-color-divider-accent) border-e-1">
            <!-- Разделы документации (#178): в шапке их нет, как у UI; на телефоне они в меню шапки -->
            <B24NavigationMenu
              :items="sectionLinks"
              orientation="vertical"
              aria-label="Разделы документации"
              data-docs-sections
            />
            <B24Separator class="my-3" />
            <div v-if="isSearchActive" class="py-3">
              <B24Input ref="input" v-model="searchTerm" placeholder="Фильтр…" class="group">
                <template #trailing>
                  <B24Kbd value="/" />
                </template>
              </B24Input>
            </div>

            <!-- Меню — сотни элементов: гидратация, когда блок виден (на телефоне aside скрыт) -->
            <LazyB24ContentNavigation
              :key="navigationKey"
              hydrate-on-visible
              :navigation="filteredNavigation"
              :collapsible="false"
              :b24ui="contentNavigationB24ui"
              class="pb-4"
            />
          </B24PageAside>
        </template>

        <slot />
      </B24Page>
    </B24Container>
  </B24Main>
</template>
