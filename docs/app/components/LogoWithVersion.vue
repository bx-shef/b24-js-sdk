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
        <!-- На экранах уже 389 px (`max-[389px]` в Tailwind 4 — width < 389px) в шапке — только знак (как у сайта UI): полное название 162 px вместе с поиском,
             AI и темой не помещалось, на 320 px страница уезжала вбок на 22 px (#235, #239). Оба варианта в разметке,
             выбор — CSS, чтобы серверная и клиентская отрисовка совпадали. -->
        <Logo class="w-auto h-[24px] shrink-0 text-label" :class="props.noPadding && 'max-[389px]:hidden'" />
        <Logo v-if="props.noPadding" collapsed class="hidden max-[389px]:block w-auto h-[24px] shrink-0 text-label" />
      </NuxtLink>

      <B24Badge
        :label="`v${config.version}`"
        color="air-primary-copilot"
        size="sm"
        :b24ui="{ label: 'text-xs text-label' }"
        class="mb-4"
        :class="props.noPadding && 'max-[389px]:hidden'"
      />
    </div>
  </div>
</template>
