/**
 * Контракт знаний семейства (bx-shef/b24-js-sdk#146): поля рядом с ответом справочных инструментов.
 * Схема — docs/public/ai/knowledge-contract.v1.json, тот же формат у b24-ui и b24-icons.
 */
export const KNOWLEDGE_PRODUCT = '@bxshefby/b24jssdk'

export type RestVersion = 'v2' | 'v3'

/** Метка раздела документации (`rest-api-ver2` / `rest-api-ver3`) — в `v2` / `v3`; иное — нет поля. */
export function restVersionOf(label: unknown): RestVersion | undefined {
  if (label === 'rest-api-ver2') return 'v2'
  if (label === 'rest-api-ver3') return 'v3'
  return undefined
}

export function knowledgeMeta(version: string, sourceUrl?: string) {
  return { product: KNOWLEDGE_PRODUCT, version, ...(sourceUrl ? { sourceUrl } : {}) }
}

/** Ответ-список с метаданными контракта знаний: текст — JSON списка, structuredContent — product и version (#205). */
export function withMeta(version: string, data: unknown) {
  // Без jsonResult: этот файл подключают и тесты вне Nitro, где автоимпортов MCP нет
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
    structuredContent: knowledgeMeta(version)
  }
}

/**
 * Путь страницы для /raw из ввода MCP (#205): поиск отдаёт путь с базовым адресом сайта и якорем.
 * Срезает базовый адрес, якорь и слеш на конце; null — если остался не путь внутри /docs/.
 */
export function docPagePath(input: string, baseUrl: string): string | null {
  let path = input.split('#')[0] ?? ''
  if (baseUrl && path.startsWith(`${baseUrl}/`)) path = path.slice(baseUrl.length)
  path = path.replace(/\/+$/, '')
  if (!/^\/docs\/[\w/.-]+$/.test(path) || path.includes('..') || path.includes('//')) return null
  return path
}
