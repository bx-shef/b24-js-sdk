import { createHash } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import sdkPackage from '../../../packages/jssdk/package.json'

const repository = 'bx-shef/b24-js-sdk'
const github = 'https://api.github.com'
const issueEndpoint = `${github}/repos/${repository}/issues`
const dailyLimit = 25
const timeoutMs = 10_000
const lookupCooldownMs = 60_000
const pageSize = 100

const expectedActions = {
  batch_search: 'выполнить несколько поисков', filter_results: 'отфильтровать результаты',
  usage_examples: 'получить примеры использования', version_support: 'уточнить поддержку в версии',
  documentation: 'прочитать документацию', example: 'получить пример', api: 'уточнить API',
  search: 'найти подходящий элемент', validation: 'проверить использование', guidance: 'получить рекомендацию',
  discover_resources: 'найти ресурсы', use_prompt: 'получить промпт', initialize_sdk: 'инициализировать SDK',
  call_rest: 'вызвать REST', paginate: 'получить следующую страницу', submit_feedback: 'отправить отзыв'
}

const observedResults = {
  missing: 'нет данных', incomplete: 'неполный ответ', incorrect: 'неверный ответ',
  error: 'ошибка', no_response: 'нет ответа'
}

export const feedbackFields = {
  feedbackId: z.uuidv4().describe('Создайте случайный UUID v4 один раз на отзыв. При повторе передайте тот же ID.'),
  kind: z.enum(['problem', 'suggestion']),
  tool: z.enum(['b24-jssdk-search-documentation', 'b24-jssdk-get-documentation-page', 'b24-jssdk-get-example', 'b24-jssdk-list-documentation-pages', 'b24-jssdk-list-getting-started-guides', 'b24-jssdk-submit-feedback']).optional().describe('Укажите tool или component. Можно указать оба.'),
  component: z.enum(['documentation', 'resources', 'prompts', 'rest-skill', 'filtering-skill', 'B24Frame', 'B24Hook', 'B24OAuth']).optional().describe('Укажите component или tool. Можно указать оба.'),
  expected: z.enum(Object.keys(expectedActions) as (keyof typeof expectedActions)[]),
  result: z.enum(Object.keys(observedResults) as (keyof typeof observedResults)[]),
  code: z.enum(['NOT_FOUND', 'INVALID_INPUT', 'TIMEOUT', 'RATE_LIMIT', 'UNAVAILABLE', 'NETWORK_ERROR', 'JSSDK_HTTP_IDEMPOTENCY_KEY_BROWSER', 'JSSDK_HTTP_REDIRECT_BLOCKED', 'BITRIX_REST_V3_EXCEPTION_METHODNOTFOUNDEXCEPTION']).optional()
}

export const feedbackSchema = z.strictObject(feedbackFields).refine(value => Boolean(value.tool || value.component), 'Укажите инструмент или компонент SDK')

export function feedbackConfig(env: NodeJS.ProcessEnv = process.env) {
  if (env.FEEDBACK_ENABLED !== 'true' || env.FEEDBACK_GITHUB_REPOSITORY !== repository) return undefined
  const token = env.FEEDBACK_GITHUB_TOKEN?.trim()
  const databasePath = env.FEEDBACK_DB_PATH
  if (!token || !databasePath) return undefined
  return { token, databasePath }
}

type FeedbackResult
  = | { status: 'sent', issueNumber: number }
    | { status: 'disabled' | 'invalid' | 'pending' | 'unknown' | 'rejected' | 'limit' | 'unavailable' }

function isIssueNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function githubClient(token: string, send: typeof fetch) {
  return (url: string, options: RequestInit = {}) => send(url, {
    ...options,
    headers: {
      'authorization': `Bearer ${token}`,
      'accept': 'application/vnd.github+json',
      'content-type': 'application/json',
      'user-agent': 'bx-shef-b24-js-sdk-docs',
      'x-github-api-version': '2022-11-28'
    },
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs)
  })
}

async function findIssue(request: ReturnType<typeof githubClient>, marker: string, since: number, startPage: number) {
  const actor = await request(`${github}/user`)
  if (!actor.ok) return { nextPage: startPage }
  const { login } = await actor.json() as { login?: string }
  if (typeof login !== 'string' || !login) return { nextPage: startPage }

  // Use the authenticated author, include closed issues and bound the lookup even on a busy repository.
  const query = new URLSearchParams({
    state: 'all', creator: login, sort: 'created', direction: 'asc',
    since: new Date(since - 60_000).toISOString(), per_page: String(pageSize)
  })
  const endPage = startPage + 3
  for (let page = startPage; page < endPage; page++) {
    query.set('page', String(page))
    const response = await request(`${issueEndpoint}?${query}`)
    if (!response.ok) return { nextPage: page }
    const issues = await response.json() as Array<{ body?: string, number?: number, pull_request?: unknown, user?: { login?: string } }>
    if (!Array.isArray(issues)) return { nextPage: page }
    const found = issues.find(item => !item?.pull_request && item?.user?.login === login && typeof item?.body === 'string'
      && item.body.split(/\r?\n/).includes(marker) && isIssueNumber(item.number))
    if (found) return { issueNumber: found.number }
    if (issues.length < pageSize) return { nextPage: 1 }
  }
  return { nextPage: endPage }
}

export async function submitAgentFeedback(
  input: unknown,
  env: NodeJS.ProcessEnv = process.env,
  send: typeof fetch = globalThis.fetch
): Promise<FeedbackResult> {
  const config = feedbackConfig(env)
  if (!config) return { status: 'disabled' }
  const parsed = feedbackSchema.safeParse(input)
  if (!parsed.success) return { status: 'invalid' }

  const { feedbackId, kind, tool, component, expected, result, code } = parsed.data
  const id = createHash('sha256').update(feedbackId.toLowerCase()).digest('hex')
  const marker = `<!-- b24-jssdk-feedback:${id} -->`
  const payload = JSON.stringify({ kind, tool, component, expected, result, code })
  const request = githubClient(config.token, send)
  const now = Date.now()
  let db: DatabaseSync | undefined
  try {
    const { DatabaseSync } = await import('node:sqlite')
    db = new DatabaseSync(config.databasePath)
    db.exec(`PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS feedback_reports (
        id TEXT PRIMARY KEY, payload TEXT NOT NULL, created INTEGER NOT NULL,
        retry_after INTEGER NOT NULL, checked INTEGER, lookup_page INTEGER NOT NULL DEFAULT 1,
        issue INTEGER, rejected INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS feedback_created ON feedback_reports (created);
      CREATE INDEX IF NOT EXISTS feedback_checked ON feedback_reports (checked);`)
    // Reserve before the only POST, including after a restart or a concurrent retry.
    const { changes } = db.prepare(`
      INSERT OR IGNORE INTO feedback_reports (id, payload, created, retry_after)
      SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM feedback_reports WHERE created > ?) < ?
    `).run(id, payload, now, now + timeoutMs, now - 86_400_000, dailyLimit)
    const storeIssue = db.prepare('UPDATE feedback_reports SET issue = ? WHERE id = ?')

    if (changes === 0) {
      const previous = db.prepare('SELECT payload, issue, rejected, created, lookup_page FROM feedback_reports WHERE id = ?').get(id)
      if (!previous) return { status: 'limit' }
      if (previous.payload !== payload) return { status: 'invalid' }
      if (isIssueNumber(previous.issue)) return { status: 'sent', issueNumber: previous.issue }
      if (previous.rejected) return { status: 'rejected' }
      const lookup = db.prepare(`
        UPDATE feedback_reports SET checked = ?
        WHERE id = ? AND issue IS NULL AND retry_after <= ?
          AND (checked IS NULL OR checked <= ?)
          AND NOT EXISTS (SELECT 1 FROM feedback_reports WHERE checked > ?)
      `).run(now, id, now, now - lookupCooldownMs, now - 2000)
      if (lookup.changes && typeof previous.created === 'number' && typeof previous.lookup_page === 'number') {
        try {
          const found = await findIssue(request, marker, previous.created, previous.lookup_page)
          if (isIssueNumber(found.issueNumber)) {
            storeIssue.run(found.issueNumber, id)
            return { status: 'sent', issueNumber: found.issueNumber }
          }
          db.prepare('UPDATE feedback_reports SET lookup_page = ? WHERE id = ? AND checked = ?').run(found.nextPage ?? 1, id, now)
        } catch {
          // A failed lookup leaves the issue unresolved and never permits another POST.
        }
      }
      return { status: 'pending' }
    }

    const subject = [component, tool].filter(Boolean).join(' / ')
    const observed = observedResults[result]
    const title = `[MCP] ${subject} — ${kind === 'suggestion' ? `предложение: ${expectedActions[expected]}` : observed}`
    const body = [
      marker,
      `Версия SDK в справочнике: \`${sdkPackage.version}\``,
      `Тип: \`${kind}\``,
      ...(component ? [`Компонент: \`${component}\``] : []),
      ...(tool ? [`Инструмент: \`${tool}\``] : []),
      `Ожидалось: ${expectedActions[expected]}`,
      `Результат: ${observed}`,
      ...(code ? [`Код: \`${code}\``] : [])
    ].join('\n\n')

    try {
      const response = await request(issueEndpoint, {
        method: 'POST',
        body: JSON.stringify({ title, body })
      })
      if (response.status >= 400 && response.status < 500 && response.status !== 408) {
        db.prepare('UPDATE feedback_reports SET rejected = 1 WHERE id = ?').run(id)
        return { status: 'rejected' }
      }
      if (response.status === 201) {
        const { number } = await response.json() as { number?: number }
        if (isIssueNumber(number)) {
          storeIssue.run(number, id)
          return { status: 'sent', issueNumber: number }
        }
      }
    } catch {
      // If GitHub had already accepted the request, the retry can recover the issue by its marker.
    }

    db.prepare('UPDATE feedback_reports SET retry_after = 0 WHERE id = ?').run(id)
    return { status: 'unknown' }
  } catch {
    return { status: 'unavailable' }
  } finally {
    db?.close()
  }
}
