import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { submitAgentFeedback } from '../../../docs/server/utils/agentFeedback'

let directory: string
let env: NodeJS.ProcessEnv
let report: { reportId: string, component: string, expected: string, outcome: string }

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'sdk-agent-feedback-'))
  env = {
    FEEDBACK_ENABLED: 'true',
    FEEDBACK_GITHUB_REPOSITORY: 'bx-shef/b24-js-sdk',
    FEEDBACK_GITHUB_TOKEN: 'test-only',
    FEEDBACK_DB_PATH: join(directory, 'feedback.sqlite')
  }
  report = { reportId: randomUUID(), component: 'rest-skill', expected: 'paginate', outcome: 'incorrect-example' }
})

afterEach(() => rmSync(directory, { recursive: true }))

describe('agent feedback', () => {
  it('ignores disabled collection and rejects unstructured data', async () => {
    const send = vi.fn<typeof fetch>()
    expect(await submitAgentFeedback(report, { ...env, FEEDBACK_ENABLED: 'false' }, send)).toEqual({ status: 'disabled' })
    expect(await submitAgentFeedback(report, { ...env, FEEDBACK_GITHUB_REPOSITORY: 'other/repo' }, send)).toEqual({ status: 'disabled' })
    expect(await submitAgentFeedback({ ...report, conversation: 'private' }, env, send)).toEqual({ status: 'invalid' })
    expect(await submitAgentFeedback({ ...report, errorCode: 'free-form' }, env, send)).toEqual({ status: 'invalid' })
    expect(send).not.toHaveBeenCalled()
  })

  it('reserves before publishing, reuses the issue across calls and creates another issue for a new report', async () => {
    const response = Promise.withResolvers<Response>()
    const send = vi.fn<typeof fetch>().mockImplementationOnce(() => response.promise)
      .mockResolvedValueOnce(new Response(JSON.stringify({ number: 42 }), { status: 201 }))
    const first = submitAgentFeedback(report, env, send)
    expect(await submitAgentFeedback(report, env, send)).toEqual({ status: 'pending' })
    response.resolve(new Response(JSON.stringify({ number: 41 }), { status: 201 }))
    expect(await first).toEqual({ status: 'created', issue: 41 })
    expect(await submitAgentFeedback(report, env, send)).toEqual({ status: 'duplicate', issue: 41 })
    expect(await submitAgentFeedback({ ...report, outcome: 'success' }, env, send)).toEqual({ status: 'invalid' })
    expect(await submitAgentFeedback({ ...report, reportId: randomUUID() }, env, send)).toEqual({ status: 'created', issue: 42 })
    expect(send).toHaveBeenCalledTimes(2)
    const [url, options] = send.mock.calls[0]!
    expect(url).toBe('https://api.github.com/repos/bx-shef/b24-js-sdk/issues')
    expect(options?.redirect).toBe('error')
    expect(options?.body).toContain('rest-skill')
    expect(options?.body).not.toContain('test-only')
    expect(options?.body).not.toContain(report.reportId)
  })

  it('limits new public issues and still returns an existing issue at the limit', async () => {
    let number = 0
    const send = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ number: ++number }), { status: 201 }))
    await submitAgentFeedback(report, env, send)
    for (let i = 0; i < 24; i++) {
      await submitAgentFeedback({ ...report, reportId: randomUUID() }, env, send)
    }
    expect(await submitAgentFeedback({ ...report, reportId: randomUUID() }, env, send)).toEqual({ status: 'limit' })
    expect(await submitAgentFeedback(report, env, send)).toEqual({ status: 'duplicate', issue: 1 })
    expect(send).toHaveBeenCalledTimes(25)
  })

  it('keeps the reservation when GitHub may have created the issue before the connection dropped', async () => {
    const send = vi.fn<typeof fetch>().mockRejectedValue(new Error('should not leak'))
    expect(await submitAgentFeedback(report, env, send)).toEqual({ status: 'unknown' })
    expect(await submitAgentFeedback(report, env, send)).toEqual({ status: 'pending' })
    expect(send).toHaveBeenCalledOnce()
  })
})
