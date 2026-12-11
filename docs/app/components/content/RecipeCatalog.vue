<script setup lang="ts">
import { recipeTitle, selectRecipePages } from '~~/shared/documentationPages'

// Каталог рецептов с фильтром по области (#134, A4): на главной — только избранные рецепты, полный каталог — здесь,
// на странице «Примеры». Отбор и порядок общие с Markdown-версией (#258).

const { data } = await useAsyncData('recipe-catalog', () =>
  queryCollection('docs')
    .where('path', 'LIKE', '/docs/examples/%')
    .select('title', 'description', 'path', 'stem', 'extension', 'stack', 'scopes', 'featured')
    .all()
)

const recipes = computed(() => selectRecipePages(data.value ?? []))

const filters = [
  { label: 'Все', value: '' },
  { label: 'CRM', value: 'crm' },
  { label: 'Задачи', value: 'task' },
  { label: 'Диск', value: 'disk' },
  { label: 'Чаты', value: 'im' },
  { label: 'OAuth', value: 'oauth' }
]
const filter = ref('')
const filtered = computed(() => {
  if (!filter.value) {
    return recipes.value
  }
  return recipes.value.filter(recipe => String(recipe.scopes ?? '').toLowerCase().split(/[\s,]+/).includes(filter.value))
})
</script>

<template>
  <div class="not-prose my-5">
    <div class="flex flex-wrap gap-2 mb-5" role="group" aria-label="Фильтр рецептов по области">
      <B24Button
        v-for="item in filters"
        :key="item.value"
        size="sm"
        :color="filter === item.value ? 'air-primary' : 'air-tertiary'"
        :aria-pressed="filter === item.value"
        :label="item.label"
        @click="filter = item.value"
      />
    </div>
    <p v-if="filtered.length === 0" class="text-muted mb-4">
      В этой области рецептов пока нет.
    </p>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <NuxtLink
        v-for="recipe in filtered"
        :key="recipe.path"
        :to="recipe.path"
        class="group block"
      >
        <B24Card
          :b24ui="{
            root: 'docs-card h-full transition-[transform,box-shadow] duration-200 hover:shadow-xl hover:-translate-y-0.5 cursor-pointer',
            body: 'p-4 flex flex-col gap-2 h-full'
          }"
        >
          <p class="font-semibold text-label">
            {{ recipeTitle(recipe.title) }}
          </p>
          <p class="text-sm text-description grow">
            {{ recipe.description }}
          </p>
          <p v-if="recipe.stack || recipe.scopes" class="text-xs text-description">
            {{ recipe.stack }}<template v-if="recipe.scopes">
              · права: <code>{{ recipe.scopes }}</code>
            </template>
          </p>
        </B24Card>
      </NuxtLink>
    </div>
  </div>
</template>
