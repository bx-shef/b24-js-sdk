<script setup lang="ts">
import { withoutTrailingSlash } from 'ufo'
import { pageTitle, selectSectionPages } from '~~/shared/documentationPages'

/**
 * Карточки страниц раздела документации для его обзорной страницы (`0.index.md`).
 * Аналог `ComponentsList` из b24-ui: раздел — `section` (`actions`, `entry-points`, `tools`),
 * группа внутри раздела — `category` из frontmatter страницы.
 *
 * Карточки страниц одной версии REST API получают класс `rest-api-verN-only`,
 * поэтому переключатель `restApi:v2 | restApi:v3` прячет лишние без перезагрузки.
 */
const props = defineProps<{
  section: string
  category: string
}>()

const { data } = await useAsyncData(() => `section-pages-${props.section}`, () =>
  queryCollection('docs')
    .where('path', 'LIKE', `/docs/${props.section}/%`)
    .select('path', 'stem', 'extension', 'category', 'title', 'description', 'navigation', 'restApiVersion')
    .all()
)
const pages = computed(() => selectSectionPages(data.value ?? [], props.section, props.category))
</script>

<template>
  <B24PageGrid class="gap-5 mb-4 mt-3">
    <B24PageCard
      v-for="page in pages"
      :key="page.path"
      :title="pageTitle(page)"
      :description="page.description"
      :to="withoutTrailingSlash(page.path)"
      :class="page.restApiVersion ? `${page.restApiVersion}-only` : undefined"
      :b24ui="{
        root: 'docs-card overflow-hidden group ring-muted',
        header: 'mb-0',
        container: 'p-0 lg:p-0',
        body: 'p-4',
        title: 'text-[15px] font-medium',
        description: 'line-clamp-2 mt-1'
      }"
    />
  </B24PageGrid>
</template>
