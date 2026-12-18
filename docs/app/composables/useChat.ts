import type { UIMessage } from 'ai'
import type { ChatPromptQueueItem } from '@bxshefby/b24ui-nuxt'
import { createSharedComposable, useLocalStorage } from '@vueuse/core'

interface ChatQuestionContext {
  restVersion: 'v2' | 'v3'
  currentPage: string | null
}

interface QueuedChatQuestion extends ChatPromptQueueItem {
  context?: ChatQuestionContext
}

export const useChat = createSharedComposable(() => {
  const storageOpen = useLocalStorage('chat-open', false)
  const messages = useLocalStorage<UIMessage[]>('chat-messages', [])
  // Запросы принадлежат вкладке. Через localStorage передаётся только история.
  const queue = ref<QueuedChatQuestion[]>([])

  const open = ref(false)
  const route = useRoute()
  const { restApiVersion } = useRestApiVersions()

  onNuxtReady(() => {
    nextTick(() => {
      open.value = storageOpen.value
    })
  })

  watch(open, (value) => {
    storageOpen.value = value
  })

  function getQuestionContext(): ChatQuestionContext {
    return {
      restVersion: restApiVersion.value === 'rest-api-ver3' ? 'v3' : 'v2',
      currentPage: route.path.startsWith('/docs/') ? route.path : null
    }
  }

  function ask(text: string) {
    const question = text.trim()
    if (question) queue.value.push({ text: question, context: getQuestionContext() })
    open.value = true
  }

  return {
    open,
    messages,
    queue,
    getQuestionContext,
    ask
  }
})
