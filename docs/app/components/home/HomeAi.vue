<script setup lang="ts">
import { VIBECODING_URL } from '~~/shared/vibecoding'

// Три пути «Для AI» — та же структура, что у UI и Icons (#178, bx-shef/b24-ui#193): вопрос в чате сайта,
// подключение агента (MCP + навыки), создание приложения. Создание живёт на общей странице UI /vibecoding/ —
// шаблоны и генератор промпта здесь не дублируем.
const config = useRuntimeConfig()
const { open: chatOpen } = useChat()
const { isEnabled: isAssistantEnabled } = useAssistant()
const { track } = useAnalytics()

// Адрес сайта из настроек сборки; без них (локальный запуск) — адрес открытой страницы, чтобы копировался полный URL
const origin = ref(config.public.canonicalUrl || config.public.siteUrl || '')
onMounted(() => {
  if (!origin.value) {
    origin.value = window.location.origin
  }
})
const mcpUrl = computed(() => `${origin.value}${config.public.baseUrl}/mcp/`)

const copied = ref(false)
async function copyMcp() {
  try {
    await navigator.clipboard.writeText(mcpUrl.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {
    copied.value = false
  }
}

function askAi() {
  track('AI Chat Opened', { source: 'home' })
  chatOpen.value = true
}
</script>

<template>
  <section id="ai">
    <h2 class="text-2xl font-bold mb-1 text-label">
      Для AI
    </h2>
    <p class="text-description mb-4">
      Задайте вопрос по документации, подключите документацию к своему агенту или соберите приложение с AI.
    </p>

    <div class="grid gap-4 lg:grid-cols-3">
      <B24Card variant="outline-alt" class="h-full" data-ai-path="ask">
        <div class="flex h-full flex-col gap-3">
          <B24Icon name="i-bx24-solid-robot" class="size-8 text-primary" aria-hidden="true" />
          <h3 class="mb-0 text-xl font-semibold text-label">
            Задать вопрос
          </h3>
          <p class="mb-0 text-description">
            Чат сайта отвечает по документации JS SDK и Bitrix24 UI: какой метод вызвать, как обойти большой список, как подписаться на события.
          </p>
          <div class="mt-auto">
            <B24Button
              v-if="isAssistantEnabled"
              label="Спросить AI"
              icon="i-bx24-outline-ai-stars"
              color="air-primary-copilot"
              data-action="ask-ai"
              @click="askAi"
            />
            <B24Button v-else label="Документация для AI" to="/docs/getting-started/ai/mcp" color="air-secondary" />
          </div>
        </div>
      </B24Card>

      <B24Card variant="outline-alt" class="h-full" data-ai-path="agent">
        <div class="flex h-full flex-col gap-3">
          <B24Icon name="i-bx24-outline-developer-resources" class="size-8 text-primary" aria-hidden="true" />
          <h3 class="mb-0 text-xl font-semibold text-label">
            Подключить агент
          </h3>
          <p class="mb-0 text-description">
            MCP-сервер и навыки для Claude Code, Cursor и VS Code: агент сам находит нужную страницу и пример. Адрес сервера:
            <code class="break-all">{{ mcpUrl }}</code>
          </p>
          <div class="mt-auto flex flex-wrap gap-2">
            <B24Button
              :label="copied ? 'Скопировано' : 'Скопировать адрес'"
              :icon="copied ? 'i-bx24-outline-check-l' : 'i-bx24-outline-copy'"
              color="air-secondary"
              aria-live="polite"
              @click="copyMcp"
            />
            <B24Button label="MCP-сервер" to="/docs/getting-started/ai/mcp" color="air-tertiary" />
            <B24Button label="Навыки" to="/docs/getting-started/ai/skills" color="air-tertiary" />
          </div>
        </div>
      </B24Card>

      <B24Card variant="outline-alt" class="h-full" data-ai-path="create">
        <div class="flex h-full flex-col gap-3">
          <B24Icon name="i-bx24-outline-ai-stars" class="size-8 text-primary" aria-hidden="true" />
          <h3 class="mb-0 text-xl font-semibold text-label">
            Создать приложение
          </h3>
          <p class="mb-0 text-description">
            Шаблон Nuxt или Vue, стартовый промпт для агента и подключение портала через JS SDK — на общей странице семейства.
          </p>
          <div class="mt-auto">
            <B24Button label="Создать приложение с AI" :to="VIBECODING_URL" target="_blank" icon="i-bx24-outline-ai-stars" color="air-primary" />
          </div>
        </div>
      </B24Card>
    </div>

    <p class="mt-4 mb-0 text-sm text-description" data-llms>
      Для своего ассистента:
      <a :href="`${config.public.baseUrl}/llms.txt`" target="_blank" class="text-primary underline-offset-2 hover:underline">llms.txt</a> — индекс документации,
      <a :href="`${config.public.baseUrl}/llms-full.txt`" target="_blank" class="text-primary underline-offset-2 hover:underline">llms-full.txt</a> — полный текст.
      <NuxtLink to="/docs/getting-started/ai/llms-txt" class="text-primary underline-offset-2 hover:underline">
        Какой выбрать
      </NuxtLink>
    </p>
  </section>
</template>
