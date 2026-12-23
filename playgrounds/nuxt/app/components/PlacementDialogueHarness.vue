<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import type { B24Frame } from '@bxshefby/b24jssdk'
import { SdkError } from '@bxshefby/b24jssdk'

const props = defineProps<{ b24: B24Frame }>()
const events = ref<string[]>([])
const busy = ref(false)
const delay = ref(3)
let controller: AbortController | undefined

async function run(kind: 'alert' | 'notification', message: string) {
  controller = new AbortController()
  const { signal } = controller
  const started = performance.now()
  const record = (event: string) => events.value.push(event + ' · ' + Math.round(performance.now() - started) + ' ms')
  events.value = []
  busy.value = true

  try {
    const reply = kind === 'alert'
      ? await props.b24.placement.showAlert({ message, title: 'SDK playground' }, { signal, onShow: () => record('show') })
      : await props.b24.placement.showNotification({ message, autoHideDelay: delay.value }, { signal })
    record(reply.result === 'error' ? 'error · ' + reply.errorCode : reply.result)
  } catch (error) {
    record(error instanceof SdkError ? error.code : 'Ошибка сценария')
  } finally {
    controller = undefined
    busy.value = false
  }
}

onUnmounted(() => controller?.abort())
</script>

<template>
  <section class="mt-6">
    <h3 class="mb-2">
      Системные сообщения портала
    </h3>
    <p>Встройка: <code>{{ b24.placement.placement }}</code>. Проверьте показ и закрытие окна через OK и Esc.</p>
    <div class="my-2 flex flex-wrap gap-2">
      <B24Button label="Показать окно" :disabled="busy" @click="run('alert', 'Окно портала')" />
      <B24Button label="Показать уведомление" :disabled="busy" @click="run('notification', 'Уведомление портала')" />
      <B24Button label="Проверить отказ окна" :disabled="busy" @click="run('alert', '')" />
      <B24Button label="Проверить отказ уведомления" :disabled="busy" @click="run('notification', '')" />
      <B24Button label="Отменить ожидание" :disabled="!busy" @click="controller?.abort()" />
      <label>
        Задержка уведомления, с
        <input v-model.number="delay" type="number" min="1" max="20">
      </label>
    </div>
    <p>Уведомление сообщает только о показе. Проверьте скрытие визуально по указанной задержке.</p>
    <ol aria-live="polite">
      <li v-for="event in events" :key="event">
        {{ event }}
      </li>
    </ol>
  </section>
</template>
