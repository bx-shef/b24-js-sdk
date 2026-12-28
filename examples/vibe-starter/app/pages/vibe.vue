<script setup lang="ts">
import { initializeB24VibeFrame, SdkError } from '@bxshefby/b24jssdk'

interface Deal { id: number, title: string }

const status = ref('Проверяем сеанс…')
const deals = ref<Deal[]>([])
const resize = useRuntimeConfig().public.vibeResize === true
const context = ref('')
const hasMore = ref(false)
const pending = ref(false)
let frame: Awaited<ReturnType<typeof initializeB24VibeFrame>>

function showError(error: unknown) {
  const code = error instanceof SdkError ? error.status : 0
  if (code === 401 || code === 403) {
    deals.value = []
    hasMore.value = false
  }
  status.value = code === 401
    ? 'Откройте приложение заново из Битрикс24.'
    : code === 403 ? 'Нет доступа к данным.' : 'Не удалось получить данные приложения.'
}

async function updateHeight() {
  await nextTick()
  if (frame.capabilities.resizeWindow) frame.resizeWindow(document.documentElement.scrollHeight)
}

async function loadMore() {
  if (pending.value || !hasMore.value) return
  pending.value = true
  try {
    const response = await frame.actions.vibecode.call.make<Deal[]>({
      method: 'deals.search',
      params: { offset: deals.value.length }
    })
    if (!response.isSuccess) throw response.getErrors().next().value
    const page = response.getData()!
    deals.value.push(...page.result)
    hasMore.value = page.hasMore && page.result.length > 0
    status.value = page.result.length ? '' : deals.value.length ? 'Больше сделок нет.' : 'Нет доступных сделок.'
  } catch (error) {
    showError(error)
  } finally {
    pending.value = false
    await updateHeight()
  }
}

onMounted(async () => {
  try {
    frame = await initializeB24VibeFrame({ endpoint: '/api/b24', placementResizeEnabled: resize })
    const { portal, bitrixUserId } = frame.context
    context.value = [portal, 'Сотрудник ' + bitrixUserId, frame.placement.placement].filter(Boolean).join(' · ')
    hasMore.value = frame.capabilities.entities.includes('deals')
    if (hasMore.value) await loadMore()
    else {
      status.value = 'Чтение сделок отключено'
      await updateHeight()
    }
  } catch (error) {
    showError(error)
  }
})
</script>

<template>
  <section class="p-6">
    <h1>Сделки в Битрикс24</h1>
    <p v-if="context">
      {{ context }}
    </p>
    <p role="status">
      {{ pending ? 'Загружаем сделки…' : status }}
    </p>
    <ul>
      <li v-for="deal in deals" :key="deal.id">
        {{ deal.id }} · {{ deal.title }}
      </li>
    </ul>
    <button v-if="hasMore" type="button" :disabled="pending" @click="loadMore">
      Загрузить ещё
    </button>
  </section>
</template>
