<script setup lang="ts">
import { useMediaQuery, useMounted } from '@vueuse/core'

const route = useRoute()
const { desktopLinks } = useHeader()
// Вторая строка шапки (разделы и версия REST API) — только в документации
const hasBottomRow = computed(() => route.path.startsWith('/docs/'))
const config = useRuntimeConfig()

// @memo @memo this for NUXT.UI.docs
const { open } = useChat()
const { isEnabled: isAssistantEnabled } = useAssistant()
const { track } = useAnalytics()

function toggleChat() {
  if (!open.value) {
    track('AI Chat Opened', { source: 'header' })
  }
  open.value = !open.value
}

// Меню-кнопка видна до xl (с открытой панелью чата — до 2xl). Если меню открыто и окно растянули за этот порог,
// b24ui прячет его классом, но окно остаётся открытым и держит блокировку прокрутки страницы — закрываем сами.
const menuOpen = ref(false)
const isXl = useMediaQuery('(min-width: 1280px)')
const is2xl = useMediaQuery('(min-width: 1536px)')
watch([isXl, is2xl, open], () => {
  if (open.value ? is2xl.value : isXl.value) {
    menuOpen.value = false
  }
})

// region ColorMode ////
const colorMode = useColorMode()

// Тёмная тема сайта — `dark`, светлая — `light` (класс `edge-light`, app.config.ts). Своя кнопка вместо
// B24ColorModeButton: та ставит светлую тему режимом `light`, а тёмной считает только `dark` — со старым
// `edge-dark` она подписывалась «на тёмную» (#70). До монтирования тема неизвестна (выбор — в браузере, иначе тема
// системы, #204): подпись кнопки нейтральная, «Переключить тему», а значок — как у тёмной.
const mounted = useMounted()
const isDarkMode = computed(() => !mounted.value || colorMode.value === 'dark' || colorMode.value === 'edge-dark')

function toggleMode() {
  colorMode.preference = isDarkMode.value ? 'light' : 'dark'
}
// endregion ////

// region Shortcuts ////
defineShortcuts({
  shift_D: () => {
    toggleMode()
  }
})
// endregion ////
</script>

<!-- eslint-disable vue/no-template-shadow -->
<template>
  <B24Header
    v-model:open="menuOpen"
    mode="drawer"
    :toggle="{ class: 'max-sm:size-11 max-sm:-ms-3' }"
    class="bg-(--ui-color-accent-soft-element-violet)/40 dark:bg-(--ui-color-copilot-bg-content-3)/40 backdrop-blur-md"
    :b24ui="{
      container: 'lg:ps-10.5 h-auto max-sm:gap-1',
      left: 'max-sm:gap-1',
      right: 'shrink-0 gap-1 max-[360px]:gap-0 sm:gap-3 max-sm:-me-3',
      center: open ? 'hidden lg:hidden 2xl:flex' : 'hidden lg:hidden xl:flex',
      toggle: open ? 'lg:inline-flex 2xl:hidden' : 'lg:inline-flex xl:hidden',
      content: open ? 'lg:flex 2xl:hidden' : 'lg:flex xl:hidden',
      overlay: open ? 'lg:block 2xl:hidden' : 'lg:block xl:hidden'
    }"
  >
    <template #left>
      <LogoWithVersion />
      <!-- Переключатель продуктов (#134, #178) — на всех ширинах от lg, как у UI. В шапке четыре пункта, поэтому
           он помещается и рядом с меню, и при открытой панели чата; на телефоне — вверху шторки (HeaderBody). -->
      <div class="hidden lg:block ms-1">
        <HeaderFamilySwitch />
      </div>
    </template>

    <!-- Открытая панель чата отнимает ~400 px, а пункты меню не сжимаются: меню выталкивало кнопки справа
         (AI, поиск, тема, GitHub) поверх заголовка панели. С открытой панелью меню показывается только от 2xl
         (1536 px), где помещается; путь к странице остаётся во второй строке (HeaderBottom). min-[…] не подходит:
         Tailwind ставит его раньше lg, и он проигрывает. Прокрутку сюда не ставить: overflow обрезает «Ресурсы».
         Без панели меню вместе с переключателем семейства помещается с ~1100 px (замер #178, четыре пункта), поэтому оно с xl, а ниже — кнопка меню (toggle/content); с панелью
         кнопка меню видна до 2xl, иначе вне /docs навигации не остаётся. Базовые классы b24ui (center `lg:flex`,
         toggle/content/overlay `lg:hidden`) tailwind-merge не убирает, если указать только xl/2xl, — их надо перекрыть на lg. -->
    <!-- unmount-on-hide=false: содержимое «Ресурсов» есть в серверном HTML (скрыто атрибутом hidden до открытия),
         чтобы ссылки семейства, в том числе «Шаблоны», видели поисковики и проверка контракта сайтов (b24-ui#226). -->
    <B24NavigationMenu
      :items="desktopLinks"
      orientation="horizontal"
      :unmount-on-hide="false"
    />

    <template #right>
      <!-- Порядок кнопок — как у UI (#178): поиск, AI, тема, GitHub -->
      <B24ContentSearchButton class="max-sm:size-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11" />
      <!-- @memo @memo this for NUXT.UI.docs -->
      <B24Tooltip text="Спросить AI">
        <B24Button
          v-if="isAssistantEnabled"
          class="max-sm:size-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          color="air-selection"
          icon="i-bx24-outline-ai-stars"
          aria-label="Спросить AI"
          @click="toggleChat"
        />
      </B24Tooltip>

      <B24Button
        class="max-sm:size-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
        color="air-tertiary-no-accent"
        :icon="isDarkMode ? 'i-bx24-outline-moon' : 'i-bx24-outline-sun'"
        :aria-label="!mounted ? 'Переключить тему' : isDarkMode ? 'Переключить на светлую тему' : 'Переключить на тёмную тему'"
        @click="toggleMode"
      />

      <div class="hidden sm:flex flex-nowrap flex-row items-center justify-end gap-3">
        <B24Button
          aria-label="bx-shef JS SDK на GitHub"
          icon="i-bx24-social-github"
          :to="config.public.gitUrl || 'https://github.com/bx-shef/b24-js-sdk'"
          target="_blank"
          color="air-tertiary-no-accent"
          class="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
        />
      </div>
    </template>
    <template #body>
      <div class="mb-2 flex justify-end">
        <B24Button
          icon="i-bx24-outline-cross-l"
          aria-label="Закрыть меню"
          @click="menuOpen = false"
        />
      </div>
      <HeaderBody />
    </template>

    <template v-if="hasBottomRow" #bottom>
      <HeaderBottom />
    </template>
  </B24Header>
</template>
