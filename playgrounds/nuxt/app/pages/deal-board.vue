<script setup lang="ts">
/**
 * Сквозной пример «b24ui + SDK + иконки» (план 02.12.2026, вайб-кодинг).
 *
 * Внутри портала: рукопожатие B24Frame → один вызов `crm.item.list` →
 * сводка и список сделок на компонентах b24ui с иконками bx24 → карточка сделки
 * в слайдере портала. Вне портала страница честно говорит, что ей нужен фрейм.
 *
 * Чистая логика — `~/utils/deal-board.ts`, её проверяет unit-тест.
 */
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import type { B24Frame } from '@bxshefby/b24jssdk'
import {
  DEAL_STATE_VIEW,
  dealAmount,
  dealListParams,
  dealPath,
  dealState,
  formatAmount,
  summarizeDeals,
  type DealRow,
  type DealState
} from '~/utils/deal-board'

const { $initializeB24Frame } = useNuxtApp()

let $b24: B24Frame | null = null
const phase = ref<'init' | 'outside' | 'loading' | 'ready' | 'error'>('init')
const errorText = ref('')
const deals = ref<DealRow[]>([])

const summary = computed(() => summarizeDeals(deals.value))
const states: DealState[] = ['progress', 'won', 'lost']

async function loadDeals(): Promise<void> {
  if (!$b24) return
  phase.value = 'loading'
  errorText.value = ''
  try {
    const response = await $b24.actions.v2.call.make<{ items: DealRow[] }>({
      method: 'crm.item.list',
      params: dealListParams(),
      requestId: 'deal-board'
    })
    if (!response.isSuccess) {
      throw new Error(response.getErrorMessages().join('; '))
    }
    deals.value = response.getData()?.result.items ?? []
    phase.value = 'ready'
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : String(error)
    phase.value = 'error'
  }
  await fitFrame()
}

/** Подогнать высоту фрейма под уже отрисованный список. Сбой здесь — не сбой загрузки. */
async function fitFrame(): Promise<void> {
  await nextTick()
  try {
    await $b24?.parent.fitWindow()
  } catch {
    // Портал не подогнал высоту — данные от этого не хуже.
  }
}

async function openDeal(id: number): Promise<void> {
  if (!$b24) return
  try {
    await $b24.slider.openPath($b24.slider.getUrl(dealPath(id)))
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : String(error)
    phase.value = 'error'
    return
  }
  // Сделку могли поменять в слайдере — перечитываем список.
  await loadDeals()
}

onMounted(async () => {
  try {
    $b24 = await $initializeB24Frame()
  } catch {
    // Вне iframe Битрикс24 рукопожатию не с кем говорить.
    phase.value = 'outside'
    return
  }
  // Заголовок — украшение: если портал его не принял, сделки всё равно грузим.
  await $b24.parent.setTitle('Сделки — пример b24ui + SDK').catch(() => {})
  await loadDeals()
})

onUnmounted(() => {
  $b24?.destroy()
  $b24 = null
})
</script>

<template>
  <div class="p-4 flex flex-col gap-4">
    <div class="flex items-center justify-between gap-2">
      <h1 class="text-(length:--ui-font-size-2xl) font-(--ui-font-weight-semi-bold) flex items-center gap-2">
        <B24Icon name="i-bx24-outline-crm" class="size-6" />
        Сделки
      </h1>
      <B24Button
        v-if="phase === 'ready' || phase === 'error'"
        icon="i-bx24-outline-refresh"
        label="Обновить"
        color="air-secondary-accent"
        @click="loadDeals"
      />
    </div>

    <B24Alert
      v-if="phase === 'outside'"
      color="air-primary-warning"
      icon="i-bx24-outline-alert"
      title="Страница работает внутри Битрикс24"
      description="Откройте её как приложение портала: данные сделок берутся через B24Frame, а вне фрейма ему не с кем связаться."
    />

    <B24Alert
      v-else-if="phase === 'error'"
      color="air-primary-alert"
      icon="i-bx24-outline-alert"
      title="Портал не отдал сделки"
      :description="errorText"
    />

    <p v-else-if="phase === 'init' || phase === 'loading'" class="text-(--b24ui-typography-description-color)">
      Загружаем сделки…
    </p>

    <template v-else>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <B24Card v-for="state in states" :key="state">
          <div class="flex items-center gap-3">
            <B24Icon :name="DEAL_STATE_VIEW[state].icon" class="size-8" />
            <div>
              <div class="text-(length:--ui-font-size-2xl) font-(--ui-font-weight-semi-bold)">
                {{ summary.count[state] }}
              </div>
              <div>{{ DEAL_STATE_VIEW[state].label }}</div>
            </div>
          </div>
        </B24Card>
      </div>

      <p>
        Сумма последних {{ deals.length }}:
        <span v-for="(amount, currency) in summary.amountByCurrency" :key="currency" class="me-3 font-(--ui-font-weight-semi-bold)">
          {{ formatAmount(amount, String(currency)) }}
        </span>
      </p>

      <p v-if="deals.length === 0">
        Сделок пока нет.
      </p>

      <ul v-else class="flex flex-col gap-2">
        <li v-for="deal in deals" :key="deal.id">
          <B24Card>
            <div class="flex items-center justify-between gap-3">
              <div class="min-w-0">
                <div class="truncate font-(--ui-font-weight-semi-bold)">
                  {{ deal.title || `Сделка #${deal.id}` }}
                </div>
                <div>{{ formatAmount(dealAmount(deal.opportunity), deal.currencyId ?? '') }}</div>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <B24Badge
                  :color="DEAL_STATE_VIEW[dealState(deal.stageSemanticId)].color"
                  :icon="DEAL_STATE_VIEW[dealState(deal.stageSemanticId)].icon"
                  :label="DEAL_STATE_VIEW[dealState(deal.stageSemanticId)].label"
                />
                <B24Button
                  icon="i-bx24-actions-open-in-40"
                  color="air-tertiary"
                  :aria-label="`Открыть сделку ${deal.title || deal.id}`"
                  @click="openDeal(deal.id)"
                />
              </div>
            </div>
          </B24Card>
        </li>
      </ul>
    </template>
  </div>
</template>
