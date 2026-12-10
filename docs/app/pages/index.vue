<script setup lang="ts">
// import { joinURL } from 'ufo'

const { data: page } = await useAsyncData('index', () => queryCollection('index').first())
if (!page.value) {
  throw createError({ status: 404, statusText: 'Страница не найдена', fatal: true })
}

const config = useRuntimeConfig()

if (import.meta.server) {
  prerenderRoutes([`${config.public.baseUrl}/raw/index.md`])

  useSchemaOrg([
    defineSoftwareApp({
      name: 'JS SDK для Битрикс24',
      operatingSystem: 'Web',
      applicationCategory: 'DeveloperApplication',
      offers: { price: 0, priceCurrency: 'USD' }
    })
  ])
}

useCanonical(`/raw/index.md`)

useSeoMeta({
  titleTemplate: '%s - JS SDK для Битрикс24',
  title: page.value.title,
  description: page.value.description,
  ogTitle: `${page.value.title} - JS SDK для Битрикс24`,
  ogDescription: page.value.description
})

// Заголовки карточек — без приставки «Рецепт:» у страниц рецептов, с заглавной буквы
const cardTitle = (title?: string) => {
  const text = (title ?? '').replace(/^(Recipe|Рецепт):\s*/, '')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// Cookbook — recipes flagged `featured: true`, ordered by the frontmatter-driven
// `cookbookOrder` (lower first; unset sorts to the end). No index.vue edit needed
// when a featured recipe is added.
const { data: cookbookRecipes } = await useAsyncData('index-cookbook', () =>
  queryCollection('docs')
    .where('category', '=', 'examples')
    .where('featured', '=', true)
    .select('title', 'description', 'path', 'stem', 'cookbookOrder')
    .all()
)
const cookbookCards = computed(() =>
  [...(cookbookRecipes.value ?? [])].sort(
    (a, b) => (a.cookbookOrder ?? Number.MAX_SAFE_INTEGER) - (b.cookbookOrder ?? Number.MAX_SAFE_INTEGER)
  )
)

const isEntry = (link: { id?: string }) => !!link.id?.startsWith('entry-')
const heroActions = computed(() => (page.value?.hero.links ?? []).filter(link => !isEntry(link)))
const heroEntries = computed(() => (page.value?.hero.links ?? []).filter(isEntry))

const iconFromIconName = (iconName?: string) => {
  if (!iconName) {
    return undefined
  }

  switch (iconName) {
    case 'EncloseTextInCodeTagIcon': return 'i-bx24-editor-enclose-text-in-code-tag'
    case 'InfoCircleIcon': return 'i-bx24-outline-info-circle'
    case 'PlayLIcon': return 'i-bx24-outline-play-l'
    case 'DemonstrationOnIcon': return 'i-bx24-outline-demonstration-on'
    case 'AiStarsIcon': return 'i-bx24-outline-ai-stars'
  }

  return undefined
}
</script>

<template>
  <main v-if="page" class="min-h-[calc(100vh-125px)]">
    <B24Container class="px-[22px] lg:px-8 py-10 sm:py-16 lg:py-20">
      <HomeHero :title="page.hero.title" :description="page.hero.description">
        <!-- Сначала два действия, ниже — три точки входа отдельной строкой (#178): «с чего начать» и «какой
             вариант мой» не смешиваются -->
        <div class="flex flex-wrap items-center gap-3">
          <B24Button
            v-for="link of heroActions"
            :key="link.label"
            v-bind="link"
            size="md"
            :icon="iconFromIconName(link?.iconName)"
          />
        </div>
        <div v-if="heroEntries.length" class="mt-4 flex flex-wrap items-center gap-2">
          <span class="text-sm text-legend me-1">Точка входа:</span>
          <B24Button
            v-for="link of heroEntries"
            :key="link.label"
            v-bind="link"
            size="sm"
            :icon="iconFromIconName(link?.iconName)"
          />
        </div>
      </HomeHero>
    </B24Container>

    <B24Container class="px-[22px] lg:px-8 pb-10 flex flex-col gap-10">
      <section>
        <h2 class="text-2xl font-bold mb-4 text-label">
          Что умеет
        </h2>
        <HomeFeatures />
      </section>

      <HomeAi />
    </B24Container>

    <div class="pt-6">
      <!-- Cookbook -->
      <B24Container class="px-[22px] lg:px-8 pb-16">
        <h2 class="text-2xl font-bold mb-2 text-label">
          Рецепты
        </h2>
        <p class="text-description mb-6">
          Готовые решения: каждый рецепт — один файл, который можно скопировать целиком, с переменными окружения, примером вывода и разделом «Ограничения».
        </p>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <NuxtLink
            v-for="card in cookbookCards"
            :key="card.path"
            :to="card.path"
            class="group block"
          >
            <B24Card
              :b24ui="{
                root: 'h-full transition-[transform,box-shadow,outline-color] duration-200 hover:shadow-xl hover:-translate-y-0.5 hover:ring-1 hover:ring-(--ui-border-color-accented) cursor-pointer',
                body: 'p-4'
              }"
            >
              <p class="font-semibold text-label mb-1">
                {{ cardTitle(card.title) }}
              </p>
              <p class="text-sm text-description">
                {{ card.description }}
              </p>
            </B24Card>
          </NuxtLink>
        </div>
        <!-- Полный каталог с фильтром — на странице «Примеры» (#134, A4) -->
        <div class="mt-6 flex flex-wrap items-center gap-3">
          <B24Button to="/docs/examples#расширенный-каталог" color="air-secondary">
            Все рецепты →
          </B24Button>
          <B24Button to="/request?source=home" color="air-tertiary">
            Нужна доработка? Оставить заявку
          </B24Button>
        </div>
      </B24Container>
    </div>
  </main>
</template>
