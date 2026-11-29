<script setup lang="ts">
import { useClipboard } from '@vueuse/core'
import { DEV_REQUEST_GOALS, DEV_REQUEST_URL, type DevRequestKind } from '~~/shared/devRequest'

/**
 * Карточка «Заявка на разработку» под ответом чата (#44, как у b24-ui). Текст — только текстом, не разметкой;
 * адрес формы — константа окна, а не поле ответа сервера. Ничего не отправляет: форму открывает и отправляет
 * пользователь, скопированный текст он вставляет в поле описания.
 */
const props = defineProps<{
  summary: string
  kind: DevRequestKind
  /** Карточка появилась в этом ответе (а не восстановлена из сохранённой беседы): только тогда считаем показ. */
  announce?: boolean
}>()

const { track } = useAnalytics()
const { copy, copied } = useClipboard({ copiedDuring: 2000 })

onMounted(() => {
  if (props.announce) {
    track(DEV_REQUEST_GOALS.suggested, { kind: props.kind })
  }
})
</script>

<template>
  <B24Card variant="outline" class="my-2" :b24ui="{ body: 'p-3 flex flex-col gap-3' }">
    <p class="text-sm font-medium">
      Заявка на разработку
    </p>
    <p class="text-sm/6 whitespace-pre-wrap break-words" data-dev-request-summary>
      {{ summary }}
    </p>
    <div class="flex flex-wrap gap-2">
      <B24Button
        size="sm"
        color="air-secondary-no-accent"
        :label="copied ? 'Скопировано' : 'Скопировать текст'"
        @click="copy(summary)"
      />
      <B24Button
        size="sm"
        label="Открыть форму"
        :to="DEV_REQUEST_URL"
        target="_blank"
        rel="noopener"
      />
    </div>
    <p class="text-xs/5 text-description">
      Форма откроется в новой вкладке: вставьте скопированный текст в поле описания.
    </p>
  </B24Card>
</template>
