<script setup lang="ts">
const config = useRuntimeConfig().public
</script>

<template>
  <div class="flex h-[58px] items-center gap-x-1.5 gap-y-0.5 max-sm:flex-wrap sm:pe-xs">
    <NuxtLink
      to="/"
      aria-label="bx-shef JS SDK — на главную"
      class="flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-(--ui-font-weight-bold) text-label min-[420px]:gap-2 min-[420px]:text-base sm:text-lg"
    >
      <Logo collapsed aria-hidden="true" class="size-[18px] shrink-0 min-[420px]:size-6" />
      <span><span class="max-[360px]:hidden">bx-shef </span>JS SDK</span>
    </NuxtLink>
    <B24Badge
      :label="`v${config.version}`"
      color="air-primary-copilot"
      size="xs"
      class="text-xs dark:text-(--ui-color-base-black-fixed) min-[420px]:mb-4"
    />
  </div>
</template>
