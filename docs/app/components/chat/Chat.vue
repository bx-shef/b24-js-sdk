<script setup lang="ts">
import type { ToolUIPart, DynamicToolUIPart } from 'ai'
import { DefaultChatTransport, isToolUIPart, isReasoningUIPart, isTextUIPart, getToolName } from 'ai'
import { Chat } from '@ai-sdk/vue'
import { isPartStreaming, isToolStreaming } from '@bxshefby/b24ui-nuxt/utils/ai'
import { useMemoize } from '@vueuse/core'
import { devRequestFromPart } from '~~/shared/devRequest'

const input = ref('')

const config = useRuntimeConfig()
const appConfig = useAppConfig()
const { data: feedbackStatus } = useFetch<{ enabled: boolean }>(
  `${config.public.baseUrl}/api/feedback-status`,
  { server: false }
)
const agentFeedback = useCookie<boolean>('b24-sdk-agent-feedback', { default: () => false })

const toast = useToast()
const { track } = useAnalytics()
const { open, messages, queue, getQuestionContext, ask } = useChat()
let _skipSync = false

// Заявка на разработку рисуется карточкой (#44). Беседа, восстановленная из памяти, показ не засчитывает.
const restoredMessageIds = new Set(messages.value.map(message => message.id))

const chat = new Chat({
  messages: [...messages.value],
  transport: new DefaultChatTransport({
    api: `${config.public.baseUrl}/api/ai`,
    // api: '/api/ai',
    // Версия REST — отдельным полем от фреймворка (#134); тему UI не шлём: сервер её не читает, а тело ограничено
    body: () => ({
      ...getQuestionContext(),
      agentFeedback: feedbackStatus.value?.enabled === true && agentFeedback.value === true
    })
  }),
  onError: (error) => {
    let message = error.message
    if (typeof message === 'string' && message[0] === '{') {
      try {
        message = JSON.parse(message).message || message
      } catch {
        // keep original message on malformed JSON
      }
    }

    toast.add({
      description: message,
      icon: 'i-bx24-outline-alert',
      color: 'air-primary-alert',
      duration: 0
    })
  },
  onFinish: () => {
    // Показ карточки заявки считается один раз: при повторной отрисовке (панель открыли снова) — уже нет
    for (const message of chat.messages) restoredMessageIds.add(message.id)
    _skipSync = true
    messages.value = [...chat.messages]
    nextTick(() => {
      _skipSync = false
    })
  }
})

const canClear = computed(() => chat.messages.length > 0)
const busy = computed(() => chat.status === 'submitted' || chat.status === 'streaming')

function sendNext() {
  if (busy.value || chat.status === 'error') return

  const next = queue.value.shift()
  if (!next) return

  // Готовые части переводят SDK в submitted без асинхронной подготовки файлов.
  track('AI Chat Message Sent')
  chat.sendMessage(
    { role: 'user', parts: [{ type: 'text', text: next.text.trim() }] },
    { body: { ...next.context } }
  )
}

// ChatPrompt добавляет ручной ввод в очередь минуя ask().
watch(() => queue.value, (items) => {
  for (const item of items) item.context ??= getQuestionContext()
}, { flush: 'sync' })

watch([() => queue.value.length, () => chat.status], sendNext, { immediate: true })

function onSubmit() {
  if (!input.value.trim()) return
  if (chat.status === 'error') chat.clearError()
  ask(input.value)
  input.value = ''
}

function sendQueuedNow() {
  if (busy.value) {
    chat.stop()
    return
  }

  if (chat.status === 'error') chat.clearError()
  sendNext()
}

// Общая история обновляет отображение, пока вкладка не ждёт собственный ответ.
watch(messages, (newMessages) => {
  if (!_skipSync && !busy.value) chat.messages = [...newMessages]
})

type ToolPart = ToolUIPart | DynamicToolUIPart
type ToolState = ToolPart['state']

function getToolMessage(state: ToolState, toolName: string, input: Record<string, string | undefined>) {
  // Подписи шагов по-русски (#71): служебные имена инструментов MCP читателю ничего не говорят
  const done = state === 'output-available'
  const page = input.path ? ` «${input.path}»` : ''
  return {
    'b24-jssdk-list-documentation-pages': done ? 'Просмотрел список страниц документации' : 'Смотрю список страниц документации…',
    'b24-jssdk-list-getting-started-guides': done ? 'Просмотрел руководства «Быстрый старт»' : 'Смотрю руководства «Быстрый старт»…',
    'b24-jssdk-get-documentation-page': done ? `Прочитал страницу${page}` : `Читаю страницу${page}…`,
    'b24-ui-search-components': done ? 'Поискал компоненты Bitrix24 UI' : 'Ищу компоненты Bitrix24 UI…',
    'b24-ui-get-component': done ? `Прочитал компонент${input.componentName ? ` «${input.componentName}»` : ''}` : `Читаю компонент${input.componentName ? ` «${input.componentName}»` : ''}…`,
    'b24-ui-search-icons': done ? `Поискал иконки${input.query ? ` «${input.query}»` : ''}` : `Ищу иконки${input.query ? ` «${input.query}»` : ''}…`,
    'b24-jssdk-submit-feedback': done ? 'Получен результат отправки отзыва' : 'Отправляю отзыв…',
    'request_development': done ? 'Подготовил заявку на разработку' : state === 'output-error' ? 'Не удалось подготовить заявку' : 'Готовлю заявку на разработку…',
    'b24-jssdk-get-example': done ? `Прочитал пример${input.exampleName ? ` «${input.exampleName}»` : ''}` : `Читаю пример${input.exampleName ? ` «${input.exampleName}»` : ''}…`
  }[toolName] || (done ? 'Поискал в документации' : 'Ищу в документации…')
}

const getCachedToolMessage = useMemoize((state: ToolState, toolName: string, input: string) =>
  getToolMessage(state, toolName, JSON.parse(input))
)

function getToolText(part: ToolPart) {
  return getCachedToolMessage(part.state, getToolName(part), JSON.stringify(part.input || {}))
}

function getDevRequest(part: ToolPart) {
  return devRequestFromPart(getToolName(part), part)
}

function getToolIcon(part: ToolPart): string {
  const toolName = getToolName(part)

  const iconMap: Record<string, string> = {
    'b24-ui-get-component': 'i-bx24-outline-file',
    'b24-ui-get-component-metadata': 'i-bx24-outline-file',
    'b24-ui-get-template': 'i-bx24-outline-file',
    'b24-ui-get-documentation-page': 'i-bx24-outline-file',
    'b24-ui-get-migration-guide': 'i-bx24-outline-file',
    'b24-ui-get-example': 'i-bx24-outline-file'
  }

  return iconMap[toolName] || 'i-bx24-outline-search'
}

function askQuestion(question: string) {
  ask(question)
}

const suggestions = appConfig.bxAssistant?.faqQuestions as {
  category: string
  items: string[]
}[]

// Очистка — сразу, без окна подтверждения, но 5 секунд её можно отменить (решение владельца, #112)
const CLEAR_UNDO_MS = 5000
// Своя плашка на каждую очистку: удаление по id завершается после анимации и закрыло бы новую с тем же id
let clearToastId: string | undefined

function clearMessages() {
  if (busy.value) {
    chat.stop()
  }
  queue.value = []
  const saved = [...chat.messages]
  messages.value = []
  chat.messages = []

  if (clearToastId) {
    toast.remove(clearToastId)
  }
  clearToastId = `chat-cleared-${Date.now()}`
  toast.add({
    id: clearToastId,
    title: 'Переписка очищена',
    duration: CLEAR_UNDO_MS,
    // Плашка ложится поверх чёрной панели чата: штатный фон (чёрный, 80%) без границы там не виден
    b24ui: { root: 'bg-(--ui-color-base-black-fixed) ring-1 ring-(--ui-color-base-5)' },
    actions: [{
      label: 'Отменить',
      color: 'air-secondary-accent',
      size: 'sm',
      onClick: () => undoClear(saved)
    }]
  })
}

function undoClear(saved: typeof chat.messages) {
  // Пока плашка висела, могли начать новую переписку — тогда возвращать нечего, чтобы не смешать её со старой
  if (chat.messages.length) {
    return
  }
  chat.messages = [...saved]
  for (const message of saved) restoredMessageIds.add(message.id)
  _skipSync = true
  messages.value = [...saved]
  nextTick(() => {
    _skipSync = false
  })
}

defineShortcuts({
  meta_i: {
    handler: () => {
      open.value = !open.value
    },
    usingInput: true
  }
})

function closeChat() {
  open.value = false
}
</script>

<template>
  <B24Sidebar
    v-model:open="open"
    side="right"
    title="Спросить AI"
    rail
    :style="{ '--sidebar-width': '26rem' }"
    :b24ui="{ root: 'base-mode bg-(--ui-color-gray-02) dark:bg-(--ui-color-base-black-fixed)', header: '', body: 'docs-chat scrollbar-thin scrollbar-transparent custom-scrollbar-transparent', actions: 'gap-0.5' }"
  >
    <template #actions>
      <B24Tooltip v-if="canClear" text="Очистить переписку">
        <B24Button
          icon="i-bx24-outline-trashcan"
          aria-label="Очистить переписку"
          size="sm"
          color="air-tertiary"
          :b24ui="{ baseLine: '[--ui-btn-icon-size:19px]' }"
          @click="clearMessages"
        />
      </B24Tooltip>
    </template>

    <template #close>
      <B24Tooltip text="Закрыть" :kbds="['meta', 'i']">
        <B24Button
          icon="i-bx24-outline-close-chat"
          aria-label="Закрыть"
          size="sm"
          color="air-tertiary"
          :b24ui="{ baseLine: '[--ui-btn-icon-size:26px]' }"
          @click="closeChat"
        />
      </B24Tooltip>
    </template>

    <B24Theme
      :b24ui="{
        prose: {
          p: { base: 'my-2 text-sm/6' },
          li: { base: 'my-0.5 text-sm/6' },
          ul: { base: 'my-2' },
          ol: { base: 'my-2' },
          h1: { base: 'text-xl mb-4' },
          h2: { base: 'text-lg mt-6 mb-3' },
          h3: { base: 'text-base mt-4 mb-2' },
          h4: { base: 'text-sm mt-3 mb-1.5' },
          code: { base: 'text-xs' },
          pre: { root: 'dark my-2', base: 'text-xs/5' },
          table: { root: 'my-2' },
          hr: { base: 'my-4' }
        }
      }"
    >
      <B24ChatMessages
        v-if="chat.messages.length"
        should-auto-scroll
        :messages="chat.messages"
        :status="chat.status"
        compact
        class="px-0 gap-2"
        :user="{ b24ui: { container: 'max-w-full' } }"
      >
        <template #indicator>
          <B24ChatTool icon="i-bx24-main-copilot-ai-2" text="Думаю…" streaming />
        </template>

        <template #content="{ message }">
          <template v-for="(part, index) in message.parts" :key="`${message.id}-${part.type}-${index}`">
            <B24ChatReasoning
              v-if="isReasoningUIPart(part)"
              :text="part.text"
              :streaming="isPartStreaming(part)"
              icon="i-bx24-outline-ai-stars"
              chevron="leading"
            >
              <ChatComark
                :value="part.text"
                :streaming="isPartStreaming(part)"
              />
            </B24ChatReasoning>

            <template v-else-if="isTextUIPart(part) && part.text.length > 0">
              <ChatComark
                v-if="message.role === 'assistant'"
                :value="part.text"
                :streaming="isPartStreaming(part)"
              />
              <p v-else-if="message.role === 'user'" class="whitespace-pre-wrap text-sm/6">
                {{ part.text }}
              </p>
            </template>

            <ChatDevRequest
              v-else-if="isToolUIPart(part) && getDevRequest(part)"
              :summary="getDevRequest(part)!.summary"
              :kind="getDevRequest(part)!.kind"
              :announce="!restoredMessageIds.has(message.id)"
            />

            <B24ChatTool
              v-else-if="isToolUIPart(part)"
              :text="getToolText(part)"
              :icon="getToolIcon(part)"
              :streaming="isToolStreaming(part)"
            />
          </template>
        </template>
      </B24ChatMessages>

      <div v-else class="flex flex-col gap-6">
        <B24PageLinks
          v-for="category in suggestions"
          :key="category.category"
          :title="category.category"
          :links="category.items.map(item => ({ label: item, onClick: () => askQuestion(item) }))"
        />
      </div>
    </B24Theme>

    <template #footer>
      <div v-if="feedbackStatus?.enabled" class="px-3 py-2">
        <B24Switch
          v-model="agentFeedback"
          label="Разрешить обезличенные отзывы в публичном GitHub"
          :disabled="busy"
        />
      </div>
      <B24ChatPrompt
        v-model="input"
        v-model:queue="queue"
        :error="chat.error"
        :status="chat.status"
        placeholder="Задайте вопрос…"
        variant="outline"
        size="sm"
        autofocus
        :rows="2"
        maxlength="1000"
        :b24ui="{
          root: '',
          body: '*:p-0! *:rounded-none! *:text-base!'
        }"
        @submit="onSubmit"
        @send="sendQueuedNow"
      >
        <template #footer>
          <div class="flex-1" />
          <B24ChatPromptSubmit
            size="sm"
            :status="chat.status"
            :disabled="!input.trim()"
            @stop="chat.stop()"
            @reload="chat.regenerate()"
          />
        </template>
      </B24ChatPrompt>
    </template>
  </B24Sidebar>
</template>
