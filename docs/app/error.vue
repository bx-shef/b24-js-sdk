<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{
  error: NuxtError
}>()

const route = useRoute()
const { style, link } = useTheme()

const { data: navigation } = await useAsyncData('navigationInError', () => queryCollectionNavigation('docs', ['restApiVersion']))

useHead({
  meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }],
  link,
  style,
  htmlAttrs: { lang: 'ru' }
})

useSeoMeta({
  titleTemplate: '%s - JS SDK для Битрикс24',
  title: props.error.status,
  // Страница ошибки в поиск не попадает
  robots: 'noindex'
})

if (import.meta.server) {
  useSeoMeta({
    ogSiteName: 'JS SDK для Битрикс24',
    twitterCard: 'summary_large_image'
  })
}
const { rootNavigation } = useNavigation(navigation)

provide('navigation', rootNavigation)
</script>

<template>
  <B24App :locale="siteLocale">
    <NuxtLoadingIndicator color="var(--ui-color-accent-main-primary)" :height="2" />

    <div :class="[route.path.startsWith('/docs/') && 'root']">
      <!-- <Banner /> -->

      <Header />

      <B24Error
        :error="error"
        :clear="{ label: 'На главную' }"
        :b24ui="{
          root: 'min-h-[calc(100vh-var(--topbar-height)-var(--topbar-height))]'
        }"
      />
      <Footer />
    </div>
  </B24App>
</template>
