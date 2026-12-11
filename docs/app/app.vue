<script setup lang="ts">
import type { ToasterProps } from '@bxshefby/b24ui-nuxt'
import { useMounted } from '@vueuse/core'

const route = useRoute()
const appConfig = useAppConfig()
const { style, link } = useTheme()
const { isEnabled: isAssistantEnabled } = useAssistant()
// @memo this for docus
// const { isEnabled: isAssistantEnabled, panelWidth: assistantPanelWidth, shouldPushContent } = useAssistant()

const { data: navigation } = await useAsyncData('navigation', () => queryCollectionNavigation('docs', ['restApiVersion', 'category', 'description', 'badge']))
useCanonical()
const colorMode = useColorMode()
const mounted = useMounted()
const lightPanel = '#F7F8FC'
const darkPanel = '#121118'
const panelColor = computed(() => colorMode.value === 'dark' || colorMode.value === 'edge-dark' ? darkPanel : lightPanel)

useHead({
  meta: [
    { name: 'viewport', content: 'width=device-width, initial-scale=1' },
    { name: 'theme-color', media: '(prefers-color-scheme: light)', content: () => mounted.value ? panelColor.value : lightPanel },
    { name: 'theme-color', media: '(prefers-color-scheme: dark)', content: () => mounted.value ? panelColor.value : darkPanel }
  ],
  link: computed(() => [
    ...link.value
  ]),
  style,
  htmlAttrs: { lang: 'ru', class: '' }
})

if (import.meta.server) {
  // Картинка для превью ссылок (Telegram, соцсети) — одна на сайт, public/og-image.png 1200×630.
  // Адрес абсолютный: превью-боты относительные не понимают; без адреса сайта (сборка без SITE_URL) — от корня.
  const ogImage = `${useRuntimeConfig().public.siteUrl || ''}/og-image.png`
  useSeoMeta({
    ogSiteName: 'JS SDK для Битрикс24',
    ogType: 'website',
    ogLocale: 'ru_RU',
    twitterCard: 'summary_large_image',
    ogImage,
    ogImageWidth: 1200,
    ogImageHeight: 630,
    ogImageType: 'image/png',
    ogImageAlt: 'JS SDK для REST API Битрикс24',
    twitterImage: ogImage
  })

  useSchemaOrg([
    defineWebSite({
      name: useSiteConfig().name
    })
  ])
}

const { rootNavigation, navigationByRestApiVersion } = useNavigation(navigation)
provide('navigation', rootNavigation)
</script>

<template>
  <B24App :toaster="appConfig.toaster as ToasterProps" :locale="siteLocale">
    <NuxtLoadingIndicator color="var(--ui-color-design-filled-warning-bg)" :height="3" />

    <div class="flex">
      <div
        class="flex-1 min-w-0"
        :class="[
          route.path.startsWith('/docs/') && 'root'
          // @memo this for docus
          // 'transition-[margin-right] duration-200 ease-linear will-change-[margin-right]'
          // { 'docus-sub-header': subNavigationMode === 'header' }
          // !!! move to attr and add quotes :style={ marginRight: shouldPushContent ? `${assistantPanelWidth}px` : '0' } !!
        ]"
      >
        <template v-if="!route.path.startsWith('/examples')">
          <!-- Баннер выпуска скрыт (решение владельца 2026-11-27): у bitrix24 он вёл на их 3.0.0; вернуть с нашим выпуском. -->
          <!-- <Banner /> -->

          <Header />
        </template>

        <NuxtLayout>
          <NuxtPage />
        </NuxtLayout>

        <template v-if="!route.path.startsWith('/examples')">
          <Footer />

          <ClientOnly>
            <Search :navigation="navigationByRestApiVersion" />
            <!-- @memo this for docus -->
            <!-- template v-if="isAssistantEnabled">
              <LazyAssistantPanel />
              <LazyAssistantFloatingInput />
            </template -->
          </ClientOnly>
        </template>
      </div>

      <!-- @memo this for NUXT.UI.docs -->
      <template v-if="isAssistantEnabled && !route.path.startsWith('/examples')">
        <ClientOnly>
          <Chat />
        </ClientOnly>
      </template>
    </div>
  </B24App>
</template>

<style>
/* Safelist (do not remove): air-custom-bg [&>div]:*:my-0 [&>div]:*:w-full w-64 w-48 h-176 h-64 !px-0 !py-0 !pt-0 !pb-0 !p-0 p-0! !justify-start !justify-end !min-h-96 h-136 !min-h-98 h-140 max-h-[341px] max-w-[1000px] scrollbar-thin */

@media (min-width: 1024px) {
  .root {
    --b24ui-header-height: 112px;
  }
}
</style>
