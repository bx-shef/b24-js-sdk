import type { UIMessage } from 'ai'
import type { ChatPromptQueueItem } from '@bxshefby/b24ui-nuxt'
import { createSharedComposable, useLocalStorage } from '@vueuse/core'

export const useChat = createSharedComposable(() => {
  const storageOpen = useLocalStorage('chat-open', false)
  const messages = useLocalStorage<UIMessage[]>('chat-messages', [])
  // Запросы принадлежат вкладке. Через localStorage передаётся только история.
  const queue = ref<ChatPromptQueueItem[]>([])

  const open = ref(false)

  onNuxtReady(() => {
    nextTick(() => {
      open.value = storageOpen.value
    })
  })

  watch(open, (value) => {
    storageOpen.value = value
  })

  function ask(text: string) {
    const question = text.trim()
    if (question) queue.value.push({ text: question })
    open.value = true
  }

  return {
    open,
    messages,
    queue,
    ask
  }
})
