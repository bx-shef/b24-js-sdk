<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import type { B24Frame } from '@bxshefby/b24jssdk'
import PlacementDialogueHarness from '~/components/PlacementDialogueHarness.vue'
import { likeDemoCount, makeLikeDemoParams, readLikeDemoFixture } from '~/utils/rest-like-demo'

definePageMeta({ layout: false })

const { $initializeB24Frame } = useNuxtApp()
const fixture = readLikeDemoFixture(useRuntimeConfig().public.restDemoFixture)
const frame = shallowRef<B24Frame>()
const connectionFailed = ref(false)
const busy = ref(false)
const result = ref('')
let active = true
let controller: AbortController | undefined

const requestPreview = computed(() => {
  if (!fixture) return
  const params = makeLikeDemoParams(fixture)
  return JSON.stringify({
    method: fixture.method,
    params: { ...params, filter: params.filter.map((clause, index) => index === 0
      ? ['id', 'in', fixture.syntheticIds.map(() => '<скрыто>')]
      : clause) }
  }, null, 2)
})

onMounted(async () => {
  try {
    const client = await $initializeB24Frame()
    if (!active) {
      client.destroy()
      return
    }
    frame.value = client
  } catch {
    if (active) connectionFailed.value = true
  }
})

onUnmounted(() => {
  active = false
  controller?.abort()
  frame.value?.destroy()
})

async function readSyntheticRows() {
  if (!fixture || !frame.value || busy.value) return
  controller = new AbortController()
  busy.value = true
  result.value = ''
  try {
    const request = {
      method: fixture.method,
      signal: controller.signal,
      timeout: 12_000
    }
    const control = await frame.value.actions.v3.call.make<{ items?: unknown }>({ ...request, params: makeLikeDemoParams(fixture, false) })
    if (!control.isSuccess || likeDemoCount(control.getData()?.result?.items, fixture.syntheticIds) === undefined) {
      result.value = 'Контрольный запрос не подтвердил доступ ко всем синтетическим шаблонам. LIKE не выполнен.'
      return
    }
    const response = await frame.value.actions.v3.call.make<{ items?: unknown }>({ ...request, params: makeLikeDemoParams(fixture) })
    const count = response.isSuccess ? likeDemoCount(response.getData()?.result?.items, fixture.matchingIds) : undefined
    result.value = count === undefined
      ? 'Проверка шаблона не пройдена. Ответ портала скрыт.'
      : `Совпало: ${count} из ${fixture.syntheticIds.length} синтетических записей. Ожидалось: ${fixture.matchingIds.length}.`
  } catch {
    result.value = 'Запрос не завершился. Ответ портала скрыт.'
  } finally {
    controller = undefined
    busy.value = false
  }
}
</script>

<template>
  <main class="mx-auto max-w-3xl px-6 py-6">
    <h1 class="mb-4 text-2xl font-semibold">
      REST v3 и системные сообщения
    </h1>
    <p v-if="connectionFailed" role="alert">
      Откройте эту страницу во фрейме тестового приложения Битрикс24.
    </p>
    <p v-else-if="!frame" role="status">
      Подключение к родительскому окну…
    </p>

    <section class="mt-6">
      <h2 class="mb-2 text-xl font-semibold">
        Поиск по шаблону LIKE
      </h2>
      <p v-if="!fixture">
        Для запуска настройте проверенный шаблон для <code>tasks.template.list</code>, поле <code>title</code> и синтетические записи.
      </p>
      <template v-else>
        <p>Сначала проверяем доступность всех синтетических шаблонов, затем отправляем этот запрос. ID скрыты.</p>
        <pre class="my-3 overflow-auto rounded border p-3" v-text="requestPreview" />
        <B24Button label="Проверить шаблон" :disabled="!frame || busy" @click="readSyntheticRows" />
        <p v-if="result" class="mt-2" role="status">
          {{ result }}
        </p>
      </template>
    </section>

    <PlacementDialogueHarness v-if="frame" :b24="frame" />
  </main>
</template>
