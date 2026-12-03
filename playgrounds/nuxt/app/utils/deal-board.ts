/**
 * Чистая логика страницы /deal-board — сквозного примера «b24ui + SDK + иконки».
 * Ничего не импортирует из SDK и Vue: так её проверяет обычный unit-тест
 * (test/integration/playgrounds/deal-board.unit.spec.ts) без портала.
 */

/** Сделка в том виде, в каком её отдаёт `crm.item.list` с полями из DEAL_SELECT. */
export type DealRow = {
  id: number
  title: string | null
  opportunity: number | string | null
  currencyId: string | null
  stageSemanticId: string | null
}

export const DEAL_SELECT = ['id', 'title', 'opportunity', 'currencyId', 'stageSemanticId'] as const

/** Тип сущности «сделка» в CRM (тот же, что EnumCrmEntityTypeId.deal в SDK). */
export const DEAL_ENTITY_TYPE_ID = 2

/** Параметры одного вызова `crm.item.list`: последние 50 сделок, свежие сверху. */
export function dealListParams() {
  return {
    entityTypeId: DEAL_ENTITY_TYPE_ID,
    order: { id: 'DESC' },
    select: [...DEAL_SELECT]
  }
}

export type DealState = 'progress' | 'won' | 'lost'

/** `stageSemanticId` CRM: P — в работе, S — успешна, F — провалена. Неизвестное — в работе. */
export function dealState(semantic: string | null | undefined): DealState {
  if (semantic === 'S') return 'won'
  if (semantic === 'F') return 'lost'
  return 'progress'
}

/** Подпись, цвет бейджа b24ui и иконка из набора bx24 для каждого состояния. */
export const DEAL_STATE_VIEW: Record<DealState, { label: string, color: 'air-primary' | 'air-primary-success' | 'air-primary-alert', icon: string }> = {
  progress: { label: 'В работе', color: 'air-primary', icon: 'i-bx24-outline-handshake' },
  won: { label: 'Успешна', color: 'air-primary-success', icon: 'i-bx24-outline-check-l' },
  lost: { label: 'Провалена', color: 'air-primary-alert', icon: 'i-bx24-outline-cross-l' }
}

/** Сумма сделки числом. CRM отдаёт её строкой или числом; мусор и пустое — 0. */
export function dealAmount(value: DealRow['opportunity']): number {
  const n = typeof value === 'number' ? value : Number.parseFloat(String(value ?? ''))
  return Number.isFinite(n) ? n : 0
}

export type DealSummary = {
  count: Record<DealState, number>
  /** Суммы по валютам: складывать рубли с долларами нельзя. */
  amountByCurrency: Record<string, number>
}

/** Сводка для карточек над таблицей: сколько сделок в каждом состоянии и на какие суммы. */
export function summarizeDeals(rows: readonly DealRow[]): DealSummary {
  const count: Record<DealState, number> = { progress: 0, won: 0, lost: 0 }
  const amountByCurrency: Record<string, number> = Object.create(null)
  for (const row of rows) {
    count[dealState(row.stageSemanticId)]++
    const currency = row.currencyId || '—'
    amountByCurrency[currency] = (amountByCurrency[currency] ?? 0) + dealAmount(row.opportunity)
  }
  return { count, amountByCurrency }
}

/** Сумма для людей: «1 840,50 BYN». Код валюты, а не символ: символов у Intl и портала разные справочники. */
export function formatAmount(amount: number, currency: string): string {
  const value = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)
  return currency && currency !== '—' ? `${value} ${currency}` : value
}

/** Путь карточки сделки в портале — его открывает `$b24.slider.openPath()`. */
export function dealPath(id: number): string {
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new TypeError(`dealPath: id сделки должен быть положительным целым, получено ${String(id)}`)
  }
  return `/crm/deal/details/${id}/`
}
