<script lang="ts">
export interface LogoWithVersionProps {
  noPadding?: boolean
}
</script>

<script setup lang="ts">
const config = useRuntimeConfig().public

const props = withDefaults(defineProps<LogoWithVersionProps>(), {
  noPadding: false
})
</script>

<template>
  <!-- В шапке на экранах уже 390 px значок версии не помещается рядом с кнопками AI, поиска и темы: страница уезжала
       вбок на 21 px (приёмка #134, 360 px). Версия видна на главной (HomeHero). -->
  <div
    class="h-[58px] overflow-hidden flex items-center relative my-0"
    :class="[
      props.noPadding ? 'ps-0 pe-xs rtl:ps-xs rtl:pe-0' : 'in-data-[dismissable-layer]:ps-[22px] lg:ps-[22px] pe-xs rtl:ps-xs rtl:lg:pe-[22px]'
    ]"
  >
    <div class=" flex flex-row flex-nowrap items-center justify-start gap-[6px]">
      <NuxtLink
        to="/"
        class="flex items-end gap-2 font-(--ui-font-weight-bold) text-xl min-w-0 shrink-0"
        aria-label="bx-shef JS SDK — на главную"
      >
        <!-- Компактный знак оставляет место для кнопок шапки с областью нажатия 44 px. -->
        <Logo class="w-auto h-[24px] shrink-0 text-label" :class="props.noPadding && 'max-[430px]:hidden'" />
        <Logo v-if="props.noPadding" collapsed class="hidden max-[430px]:block w-auto h-[24px] shrink-0 text-label" />
      </NuxtLink>

      <span
        class="mb-4 text-xs text-description"
        :class="props.noPadding && 'max-[430px]:hidden'"
      >v{{ config.version }}</span>
    </div>
  </div>
</template>
