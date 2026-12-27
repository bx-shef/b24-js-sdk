<script setup lang="ts">
import { initializeB24VibeFrame, SdkError } from '@bxshefby/b24jssdk'

interface Deal { id: number, title: string }

const status = ref('Проверяем сеанс…')
const deals = ref<Deal[]>([])
const resize = useRuntimeConfig().public.vibeResize === true

onMounted(async () => {
  try {
    const b24VibeCode = await initializeB24VibeFrame({ endpoint: '/api/b24', placementResizeEnabled: resize })
    const { portal, bitrixUserId } = b24VibeCode.context
    status.value = [portal, 'Сотрудник ' + bitrixUserId, b24VibeCode.placement.placement].filter(Boolean).join(' · ')
    if (b24VibeCode.capabilities.entities.includes('deals')) {
      const response = await b24VibeCode.actions.vibecode.call.make<Deal[]>({
        method: 'deals.search',
        params: { offset: 0 }
      })
      if (!response.isSuccess) throw response.getErrors().next().value
      deals.value = response.getData()!.result
      if (!deals.value.length) status.value += ' · Нет доступных сделок'
    } else {
      status.value += ' · Чтение сделок отключено'
    }
    await nextTick()
    if (b24VibeCode.capabilities.resizeWindow) b24VibeCode.resizeWindow(document.documentElement.scrollHeight)
  } catch (error) {
    const code = error instanceof SdkError ? error.status : 0
    status.value = code === 401
      ? 'Откройте приложение заново из Битрикс24.'
      : code === 403 ? 'Нет доступа к данным.' : 'Не удалось получить данные приложения.'
  }
})
</script>

<template>
  <section class="p-6">
    <h1>Сделки в Битрикс24</h1>
    <p role="status">
      {{ status }}
    </p>
    <ul>
      <li v-for="deal in deals" :key="deal.id">
        {{ deal.id }} · {{ deal.title }}
      </li>
    </ul>
  </section>
</template>
