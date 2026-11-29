/**
 * Ранжированный поиск по разделам документации для MCP (#134, A3).
 *
 * Агенту не нужно сначала грузить все страницы: запрос — русская задача («загрузить файл на Диск») или точное
 * имя (`callList`, `crm.item.list`, `B24Hook`), ответ — несколько лучших разделов с коротким фрагментом и адресом.
 *
 * Счёт простой и объяснимый: совпадение слова в заголовке раздела весит больше, чем в тексте; точное имя
 * (с точкой, подчёркиванием или в camelCase) — ещё больше; раздел, где нашлись все слова запроса, — выше.
 * Русские слова сравниваются по началу (до 5 букв), чтобы «фильтрация» находила «фильтр».
 * Совпадение в заголовке самой страницы весит больше раздела; руководства по миграции — меньше: они называют
 * всё подряд, а за ответом агенту нужна основная страница.
 */

export interface DocSection {
  /** Путь страницы с якорем: `/docs/actions/call-list#ограничения` */
  id: string
  title: string
  /** Заголовки выше раздела: страница и родительские разделы */
  titles: string[]
  content: string
  /** Версия REST API страницы, если она только для одной версии */
  restApiVersion?: string | null
}

export interface DocHit {
  /** Путь заголовков: «Страница › Раздел» */
  title: string
  path: string
  snippet: string
  score: number
  restApiVersion?: string
}

const SNIPPET_LENGTH = 240
// Не больше слов из запроса: длинный запрос не должен стоить анониму полный проход на каждое слово
const MAX_TERMS = 12

// Русская задача ↔ имена SDK: синоним добавляет очки, но не входит в условие «найдены все слова запроса».
// Ключ — начало слова, как его режет terms() (кириллица — до 5 букв).
const SYNONYMS: Record<string, string[]> = {
  батч: ['batch'],
  пакет: ['batch'],
  batch: ['пакет'],
  выгру: ['fetchlist', 'calllist'],
  списо: ['calllist', 'fetchlist'],
  вебху: ['b24hook', 'webhook'],
  webhook: ['вебху', 'b24hook'],
  токен: ['oauth'],
  событ: ['pull', 'event'],
  встро: ['placement', 'b24frame'],
  фрейм: ['b24frame'],
  лимит: ['limiter'],
  ошибк: ['error']
}
const MIGRATION_WEIGHT = 0.5

interface Term {
  text: string
  /** Точное имя: метод SDK, метод REST, класс */
  exact: boolean
  /** Синоним слова запроса: добавляет очки, но не обязателен */
  synonym?: boolean
}

function terms(query: string): Term[] {
  const seen = new Set<string>()
  const result: Term[] = []
  for (const raw of query.split(/[\s,;:!?«»"'()[\]{}<>]+/)) {
    const word = raw.replace(/^[.\-_]+|[.\-_]+$/g, '')
    if (word.length < 2) continue
    const exact = /[._]/.test(word) || /[a-z][A-Z]/.test(word)
    let text = word.toLowerCase()
    if (!exact && /^\p{Script=Cyrillic}+$/u.test(text) && text.length > 5) {
      text = text.slice(0, 5)
    }
    if (seen.has(text)) continue
    seen.add(text)
    result.push({ text, exact })
    if (result.filter(term => !term.synonym).length >= MAX_TERMS) break
  }
  for (const term of [...result]) {
    for (const synonym of SYNONYMS[term.text] ?? []) {
      if (seen.has(synonym)) continue
      seen.add(synonym)
      result.push({ text: synonym, exact: false, synonym: true })
    }
  }
  return result
}

function count(haystack: string, needle: string): number {
  let n = 0
  let index = haystack.indexOf(needle)
  while (index !== -1 && n < 3) {
    n++
    index = haystack.indexOf(needle, index + needle.length)
  }
  return n
}

function snippet(content: string, needles: string[]): string {
  const text = content.replace(/\s+/g, ' ').trim()
  const lower = text.toLowerCase()
  const positions = needles.map(needle => lower.indexOf(needle)).filter(index => index !== -1)
  const first = positions.length ? Math.min(...positions) : 0
  const start = Math.max(0, first - 60)
  const cut = text.slice(start, start + SNIPPET_LENGTH)
  return `${start > 0 ? '…' : ''}${cut}${start + SNIPPET_LENGTH < text.length ? '…' : ''}`
}

export function rankSections(sections: DocSection[], query: string, limit = 8): DocHit[] {
  const list = terms(query)
  if (!list.length) return []

  const hits: DocHit[] = []
  for (const section of sections) {
    const title = section.title.toLowerCase()
    const titles = section.titles.join(' ').toLowerCase()
    const content = section.content.toLowerCase()
    const isPage = !section.id.includes('#')

    let score = 0
    let matched = 0
    const required = list.filter(term => !term.synonym).length
    for (const term of list) {
      const inTitle = title.includes(term.text)
      const inTitles = titles.includes(term.text)
      const inContent = count(content, term.text)
      if (!inTitle && !inTitles && !inContent) continue
      if (!term.synonym) matched++
      score += (inTitle ? (isPage ? 11 : 5) : 0) + (inTitles ? 2 : 0) + inContent
      if (term.exact) {
        score += (inTitle || inTitles ? 8 : 0) + (inContent ? 4 : 0)
      }
    }
    if (!score) continue
    if (matched === required && required > 1) {
      score += 5
    }
    if (section.id.includes('/migration/')) {
      score = Math.round(score * MIGRATION_WEIGHT)
    }

    hits.push({
      title: [...section.titles, section.title].filter(Boolean).filter((value, index, all) => all.indexOf(value) === index).join(' › '),
      path: section.id,
      snippet: snippet(section.content, list.filter(term => !term.synonym).map(term => term.text)),
      score,
      ...(section.restApiVersion ? { restApiVersion: section.restApiVersion } : {})
    })
  }

  return hits.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path)).slice(0, Math.max(1, Math.min(limit, 20)))
}
