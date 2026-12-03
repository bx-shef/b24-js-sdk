<script setup lang="ts">
import { withoutTrailingSlash } from 'ufo'
import { useClipboard } from '@vueuse/core'

const route = useRoute()
const toast = useToast()
const { copy, copied } = useClipboard()
const config = useRuntimeConfig()
const { track } = useAnalytics()

const mdPath = computed(() => `${withoutTrailingSlash(`${config.public.siteUrl}${config.public.baseUrl}/raw${route.path}`)}.md`)

// @see aiPrompt в docs/app/pages/docs/[...slug]/index.vue
const aiPrompt = computed(() => `Я читаю документацию JS SDK Битрикс24: ${mdPath.value}\nПомоги разобраться, как этим пользоваться: объясняй понятия, приводи примеры и помогай с отладкой по этой странице. Отвечай по-русски.`)

const items = [
  {
    label: 'Скопировать ссылку на Markdown',
    avatar: { icon: 'i-bx24-outline-link' },
    onSelect() {
      track('Page Action', { action: 'Copy Markdown Link', page: route.path })
      copy(mdPath.value)
      toast.add({
        title: 'Скопировано',
        icon: 'i-bx24-outline-circle-check'
      })
    }
  },
  {
    label: 'Открыть как Markdown',
    avatar: { icon: 'i-bx24-file-type-markdown' },
    target: '_blank',
    to: `${withoutTrailingSlash(`${config.public.baseUrl}/raw${route.path}`)}.md`,
    onSelect() {
      track('Page Action', { action: 'View as Markdown', page: route.path })
    }
  },
  {
    label: 'Открыть в ChatGPT',
    avatar: { src: `${config.public.baseUrl}/avatar/openai.svg` },
    target: '_blank',
    to: `https://chatgpt.com/?prompt=${encodeURIComponent(aiPrompt.value)}`,
    onSelect() {
      track('Page Action', { action: 'Open in ChatGPT', page: route.path })
    }
  },
  {
    label: 'Открыть в Claude',
    avatar: { src: `${config.public.baseUrl}/avatar/anthropic.svg` },
    target: '_blank',
    to: `https://claude.ai/new?q=${encodeURIComponent(aiPrompt.value)}`,
    onSelect() {
      track('Page Action', { action: 'Open in Claude', page: route.path })
    }
  }
]

async function copyPage() {
  track('Page Action', { action: 'Copy Page', page: route.path })
  await copy(await $fetch<string>(`${withoutTrailingSlash(`/raw${route.path}`)}.md`))
}
</script>

<!-- Форк: меню шире родительского (w-54): русские пункты «Скопировать ссылку на Markdown» в 216 px обрезались -->
<template>
  <B24FieldGroup no-split size="sm">
    <B24Button
      color="air-secondary-accent"
      label="Скопировать страницу"
      :icon="copied ? 'i-bx24-outline-circle-check' : 'i-bx24-outline-copy'"
      :b24ui="{
        leadingIcon: [copied ? 'text-(--ui-color-accent-main-success)' : 'text-(--ui-btn-color)']
      }"
      @click="copyPage"
    />
    <B24DropdownMenu
      :items="items"
      :content="{ side: 'bottom', align: 'end', sideOffset: 4 }"
      :b24ui="{ content: 'w-72', viewport: 'w-72' }"
    >
      <B24Button color="air-secondary-accent" use-dropdown aria-label="Другие действия со страницей" />
    </B24DropdownMenu>
  </B24FieldGroup>
</template>
