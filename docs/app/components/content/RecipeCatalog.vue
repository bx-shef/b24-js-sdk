<script setup lang="ts">
// Каталог рецептов с фильтром по области (#134, A4): на главной — только избранные рецепты, полный каталог — здесь,
// на странице «Примеры». Берутся все страницы /docs/examples/*, кроме введения и избранных (они выше в «Кулинарной книге»).
// В /raw, llms-full.txt и MCP компонентов нет: там тот же список строит transformMDC.ts (#238) — тот же отбор,
// порядок по номеру и заголовок без «Рецепт:». Меняете отбор здесь — поменяйте и там.

// Номер в имени файла задаёт порядок: «…/10.error-handling» должен идти после «…/2.…», а не перед ним
const stemOrder = (stem?: string) => {
  const seg = (stem ?? '').split('/').pop() ?? ''
  const n = Number.parseInt(seg, 10)
  return Number.isNaN(n) ? Number.MAX_SAFE_INTEGER : n
}

// Без приставки «Рецепт:», с заглавной буквы
const cardTitle = (title?: string) => {
  const text = (title ?? '').replace(/^(Recipe|Рецепт):\s*/, '')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const { data } = await useAsyncData('recipe-catalog', () =>
  queryCollection('docs')
    .where('path', 'LIKE', '/docs/examples/%')
    .select('title', 'description', 'path', 'stem', 'stack', 'scopes', 'featured')
    .all()
)

const recipes = computed(() =>
  [...(data.value ?? [])]
    // `.navigation.yml` раздела — настройки меню, не рецепт (#235)
    .filter(recipe => !recipe.featured && recipe.path !== '/docs/examples' && !(recipe.path.split('/').pop() ?? '').startsWith('.'))
    .sort((a, b) => stemOrder(a.stem) - stemOrder(b.stem))
)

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
            root: 'h-full transition-[transform,box-shadow] duration-200 hover:shadow-xl hover:-translate-y-0.5 cursor-pointer',
            body: 'p-4 flex flex-col gap-2 h-full'
          }"
        >
          <p class="font-semibold text-label">
            {{ cardTitle(recipe.title) }}
          </p>
          <p class="text-sm text-muted grow">
            {{ recipe.description }}
          </p>
          <p v-if="recipe.stack || recipe.scopes" class="text-xs text-legend">
            {{ recipe.stack }}<template v-if="recipe.scopes">
              · права: <code>{{ recipe.scopes }}</code>
            </template>
          </p>
        </B24Card>
      </NuxtLink>
    </div>
  </div>
</template>
