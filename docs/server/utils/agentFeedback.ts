import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import sdkPackage from '../../../packages/jssdk/package.json'

export const feedbackToolName = 'b24-jssdk-submit-feedback'

const repository = 'bx-shef/b24-js-sdk'
const dailyLimit = 25

export const feedbackFields = {
  reportId: z.uuidv4().describe('UUID v4 случайно создаётся один раз на отзыв. При повторе отправляйте тот же ID.'),
  component: z.enum(['mcp-search', 'mcp-page', 'mcp-example', 'mcp-navigation', 'rest-skill', 'filtering-skill', 'B24Frame', 'B24Hook', 'B24OAuth']),
  expected: z.enum(['find-documentation', 'get-example', 'initialize-sdk', 'call-rest', 'paginate']),
  outcome: z.enum(['success', 'missing-information', 'incorrect-example', 'error']),
  errorCode: z.enum(['NETWORK_ERROR', 'JSSDK_HTTP_IDEMPOTENCY_KEY_BROWSER', 'JSSDK_HTTP_REDIRECT_BLOCKED', 'BITRIX_REST_V3_EXCEPTION_METHODNOTFOUNDEXCEPTION']).optional()
}
const feedbackSchema = z.strictObject(feedbackFields)

export function feedbackConfig(env: NodeJS.ProcessEnv = process.env) {
  if (env.FEEDBACK_ENABLED !== 'true' || env.FEEDBACK_GITHUB_REPOSITORY !== repository) return undefined
  const token = env.FEEDBACK_GITHUB_TOKEN?.trim()
  const databasePath = env.FEEDBACK_DB_PATH
  if (!token || !databasePath) return undefined
  return { token, databasePath }
}

type FeedbackResult
  = | { status: 'created' | 'duplicate', issue: number }
    | { status: 'disabled' | 'invalid' | 'pending' | 'unknown' | 'rejected' | 'limit' | 'unavailable' }

export async function submitAgentFeedback(
  input: unknown,
  env: NodeJS.ProcessEnv = process.env,
  send: typeof fetch = globalThis.fetch
): Promise<FeedbackResult> {
  const config = feedbackConfig(env)
  if (!config) return { status: 'disabled' }
  const parsed = feedbackSchema.safeParse(input)
  if (!parsed.success) return { status: 'invalid' }

  const { reportId, component, expected, outcome, errorCode } = parsed.data
  const id = reportId.toLowerCase()
  const payload = JSON.stringify({ component, expected, outcome, errorCode })
  const now = Date.now()
  let db: DatabaseSync | undefined
  try {
    const { DatabaseSync } = await import('node:sqlite')
    db = new DatabaseSync(config.databasePath)
    db.exec(`PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY, payload TEXT NOT NULL, time INTEGER NOT NULL, issue INTEGER, rejected INTEGER NOT NULL DEFAULT 0
    )`)
    // Reserve atomically before any network call. Uncertain results keep their reservation.
    const { changes } = db.prepare(`
      INSERT OR IGNORE INTO feedback (id, payload, time)
      SELECT ?, ?, ? WHERE (SELECT COUNT(*) FROM feedback WHERE time > ?) < ?
    `).run(id, payload, now, now - 86_400_000, dailyLimit)

    if (changes === 0) {
      const previous = db.prepare('SELECT payload, issue, rejected FROM feedback WHERE id = ?').get(id)
      if (!previous) return { status: 'limit' }
      if (previous.payload !== payload) return { status: 'invalid' }
      if (typeof previous.issue === 'number') return { status: 'duplicate', issue: previous.issue }
      return { status: previous.rejected ? 'rejected' : 'pending' }
    }

    // Build the public issue from closed enums and the site's own SDK version.
    const body = [
      `Версия SDK в справочнике: \`${sdkPackage.version}\``,
      `Инструмент или компонент: \`${component}\``,
      `Ожидаемое действие: \`${expected}\``,
      `Результат: \`${outcome}\``,
      ...(errorCode ? [`Код ошибки: \`${errorCode}\``] : [])
    ].join('\n\n')

    try {
      const response = await send(`https://api.github.com/repos/${repository}/issues`, {
        method: 'POST',
        headers: {
          'authorization': `Bearer ${config.token}`,
          'accept': 'application/vnd.github+json',
          'content-type': 'application/json',
          'user-agent': 'bx-shef-b24-js-sdk-docs',
          'x-github-api-version': '2022-11-28'
        },
        body: JSON.stringify({ title: `Отзыв об SDK: ${component} — ${outcome}`, body }),
        redirect: 'error',
        signal: AbortSignal.timeout(10000)
      })
      if (response.status >= 400 && response.status < 500) {
        db.prepare('UPDATE feedback SET rejected = 1 WHERE id = ?').run(id)
        return { status: 'rejected' }
      }
      if (response.status !== 201) return { status: 'unknown' }
      const result = await response.json() as { number?: number }
      if (typeof result.number !== 'number' || !Number.isSafeInteger(result.number) || result.number <= 0) {
        return { status: 'unknown' }
      }
      db.prepare('UPDATE feedback SET issue = ? WHERE id = ?').run(result.number, id)
      return { status: 'created', issue: result.number }
    } catch {
      return { status: 'unknown' }
    }
  } catch {
    return { status: 'unavailable' }
  } finally {
    db?.close()
  }
}
