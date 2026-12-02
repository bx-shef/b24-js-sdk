<script setup lang="ts">
import type { ContentNavigationItem } from '@nuxt/content'

const navigation = inject<Ref<ContentNavigationItem[]>>('navigation')

const route = useRoute()
const { mobileLinks } = useHeader()
const { navigationMenuByCategory } = useNavigation(navigation!)
const version = useRuntimeConfig().public.version
</script>

<template>
  <HeaderFamilySwitch block class="mb-4" />

  <!-- Версия SDK в мобильном меню (#204): в шапке уже 390 px значок не помещается -->
  <p class="mb-4 flex items-center gap-2 text-sm text-description">
    Версия SDK
    <B24Badge :label="`v${version}`" color="air-primary-copilot" size="xs" />
  </p>

  <B24NavigationMenu
    orientation="vertical"
    :items="mobileLinks"
    class="-mx-2.5"
  />

  <template v-if="route.path.startsWith('/docs/')">
    <B24Separator type="dashed" class="mt-4 mb-6" />

    <div class="flex flex-col gap-2 mb-5.5">
      <RestApiVersionTabs />
    </div>

    <div class="flex flex-col gap-2 mb-5.5">
      <B24NavigationMenu
        :items="navigationMenuByCategory"
        orientation="vertical"
        :b24ui="{ linkLeadingBadge: 'mt-auto -top-[4px] left-auto -right-[50px] bg-blue-500' }"
      />
    </div>
  </template>
</template>
