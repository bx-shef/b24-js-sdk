/**
 * Заявка на разработку из чата «Спросить AI» — как у b24-ui (#44): инструмент `request_development` и карточка.
 * Адрес формы — константа: ни модель, ни ответ сервера его не задают. Сервер (инструмент) и окно чата берут его отсюда.
 */
export const DEV_REQUEST_URL = '/request/?source=chat'

/** Тип заявки в CRM (поле `type` формы, общий с b24-ui). */
export const DEV_REQUEST_TYPE = 'dev'

export const DEV_REQUEST_KINDS = ['feature', 'bug', 'question'] as const
export type DevRequestKind = typeof DEV_REQUEST_KINDS[number]

/** Предел краткого описания запроса, знаков. */
export const DEV_REQUEST_SUMMARY_MAX = 1500

/** Цели Метрики — те же имена, что у b24-ui. */
export const DEV_REQUEST_GOALS = {
  suggested: 'Dev Request Suggested',
  opened: 'Dev Request Form Opened',
  submitted: 'Dev Request Form Submitted'
} as const

export function isDevRequestKind(value: unknown): value is DevRequestKind {
  return typeof value === 'string' && (DEV_REQUEST_KINDS as readonly string[]).includes(value)
}

/**
 * Данные карточки из части сообщения: только готовый результат `request_development` с непустым `summary`,
 * иначе `null` (вызов идёт, ошибка, другой инструмент). Адрес формы из результата не берётся.
 */
export function devRequestFromPart(toolName: string, part: { state?: string, output?: unknown }): { summary: string, kind: DevRequestKind } | null {
  if (toolName !== 'request_development' || part.state !== 'output-available') {
    return null
  }
  const output = part.output as { summary?: unknown, kind?: unknown } | undefined
  if (typeof output?.summary !== 'string' || !output.summary.trim()) {
    return null
  }

  return { summary: output.summary, kind: isDevRequestKind(output.kind) ? output.kind : 'question' }
}
