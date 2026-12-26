import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { submitAgentFeedback } from '../../../docs/server/feedback/report'

let directory: string
let env: NodeJS.ProcessEnv
let report: { feedbackId: string, kind: string, component: string, expected: string, result: string }

const created = (number: number) => Response.json({ number }, { status: 201 })

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'sdk-agent-feedback-'))
  env = {
    FEEDBACK_ENABLED: 'true',
    FEEDBACK_GITHUB_REPOSITORY: 'bx-shef/b24-js-sdk',
    FEEDBACK_GITHUB_TOKEN: 'test-only',
    FEEDBACK_DB_PATH: join(directory, 'feedback.sqlite')
  }
  report = { feedbackId: randomUUID(), kind: 'problem', component: 'rest-skill', expected: 'paginate', result: 'incorrect' }
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  rmSync(directory, { recursive: true })
})

describe('agent feedback', () => {
  it('defaults to disabled and refuses arbitrary fields, missing targets, and unsafe values', async () => {
    const send = vi.fn<typeof fetch>()
    for (const override of [{ FEEDBACK_ENABLED: undefined }, { FEEDBACK_ENABLED: 'false' },
      { FEEDBACK_GITHUB_REPOSITORY: 'other/repo' }, { FEEDBACK_GITHUB_TOKEN: undefined }]) {
      expect(await submitAgentFeedback(report, { ...env, ...override }, send)).toEqual({ status: 'disabled' })
    }
    for (const invalid of [{ conversation: 'private' }, { code: 'free-form' }, { tool: 'b24-ui-get-example' },
      { component: 'B24 UI' }, { kind: 'other' }, { feedbackId: 'client-id' }, { expected: 'custom' }, { component: undefined }]) {
      expect(await submitAgentFeedback({ ...report, ...invalid }, env, send)).toEqual({ status: 'invalid' })
    }
    expect(send).not.toHaveBeenCalled()
  })

  it('publishes only enumerated data, reserves atomically and returns one success format', async () => {
    const response = Promise.withResolvers<Response>()
    const send = vi.fn<typeof fetch>().mockImplementationOnce(() => response.promise)
      .mockResolvedValueOnce(created(42))
    const first = submitAgentFeedback(report, env, send)
    expect(await submitAgentFeedback(report, env, send)).toEqual({ status: 'pending' })
    response.resolve(created(41))
    expect(await first).toEqual({ status: 'sent', issueNumber: 41 })
    expect(await submitAgentFeedback(report, env, send)).toEqual({ status: 'sent', issueNumber: 41 })
    expect(await submitAgentFeedback({ ...report, kind: 'suggestion' }, env, send)).toEqual({ status: 'invalid' })
    expect(await submitAgentFeedback({
      ...report, feedbackId: randomUUID(), kind: 'suggestion', expected: 'example', result: 'incomplete', tool: 'b24-jssdk-get-example', code: 'NOT_FOUND'
    }, env, send)).toEqual({ status: 'sent', issueNumber: 42 })
    expect(send).toHaveBeenCalledTimes(2)
    const [url, options] = send.mock.calls[0]!
    const { title, body } = JSON.parse(String(options?.body))
    expect(url).toBe('https://api.github.com/repos/bx-shef/b24-js-sdk/issues')
    expect(options?.redirect).toBe('error')
    expect(Object.keys(JSON.parse(String(options?.body))).sort()).toEqual(['body', 'title'])
    expect(title).toContain('rest-skill')
    expect(body).toMatch(/<!-- b24-jssdk-feedback:[a-f0-9]{64} -->/)
    expect(body).toMatch(/Версия SDK в справочнике: `\d+\.\d+\.\d+/)
    expect(body).not.toContain('test-only')
    expect(body).not.toContain(report.feedbackId)
    const suggestion = JSON.parse(String(send.mock.calls[1]?.[1]?.body))
    expect(suggestion.title).toBe('[MCP] rest-skill / b24-jssdk-get-example — предложение: получить пример')
    expect(suggestion.body).toContain('Код: `NOT_FOUND`')
  })

  it('rejects extra fields at the MCP boundary before the tool handler runs', async () => {
    const requireFromDocs = createRequire(new URL('../../../docs/package.json', import.meta.url))
    const { McpServer } = requireFromDocs('@modelcontextprotocol/sdk/server/mcp.js')
    const { Client } = requireFromDocs('@modelcontextprotocol/sdk/client/index.js')
    const { InMemoryTransport } = requireFromDocs('@modelcontextprotocol/sdk/inMemory.js')
    vi.stubGlobal('defineMcpTool', (definition: unknown) => definition)
    // Load the Nitro tool with its auto-import stub inside Vitest, outside the SDK test typecheck graph.
    const toolPath = '../../../docs/server/mcp/tools/b24-jssdk-submit-feedback.ts'
    const { default: tool } = await import(/* @vite-ignore */ toolPath)
    const server = new McpServer({ name: 'feedback-test', version: '1' })
    const client = new Client({ name: 'feedback-client', version: '1' })
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    const handler = vi.fn(() => ({ content: [] }))
    server.registerTool(tool.name, { inputSchema: tool.inputSchema }, handler)
    try {
      await server.connect(serverTransport)
      await client.connect(clientTransport)
      const response = await client.callTool({ name: tool.name, arguments: { ...report, transcript: 'private' } })
      expect(response.isError).toBe(true)
      expect(handler).not.toHaveBeenCalled()
    } finally {
      await client.close()
      await server.close()
    }
  })

  it('limits new issues and still returns the original issue at the limit', async () => {
    let number = 0
    const send = vi.fn<typeof fetch>(async () => created(++number))
    await submitAgentFeedback(report, env, send)
    for (let i = 0; i < 24; i++) {
      await submitAgentFeedback({ ...report, feedbackId: randomUUID() }, env, send)
    }
    expect(await submitAgentFeedback({ ...report, feedbackId: randomUUID() }, env, send)).toEqual({ status: 'limit' })
    expect(await submitAgentFeedback(report, env, send)).toEqual({ status: 'sent', issueNumber: 1 })
    expect(send).toHaveBeenCalledTimes(25)
  })

  it('recovers a closed issue by its exact marker and authenticated author after the POST connection drops', async () => {
    let body: string
    const send = vi.fn<typeof fetch>(async (url, options) => {
      if (options?.method === 'POST') {
        body = JSON.parse(String(options.body)).body
        throw new Error('response lost')
      }
      const target = new URL(String(url))
      if (target.pathname === '/user') return Response.json({ login: 'sdk-bot' })
      expect(target.searchParams.get('state')).toBe('all')
      expect(target.searchParams.get('creator')).toBe('sdk-bot')
      return Response.json([
        { number: 9, body, user: { login: 'someone-else' } },
        { number: 10, body, user: { login: 'sdk-bot' }, pull_request: {} },
        { number: 11, body: 'No marker match', user: { login: 'sdk-bot' } },
        { number: 12, body, user: { login: 'sdk-bot' }, state: 'closed' }
      ])
    })
    expect(await submitAgentFeedback(report, env, send)).toEqual({ status: 'unknown' })
    expect(await submitAgentFeedback(report, env, send)).toEqual({ status: 'sent', issueNumber: 12 })
    expect(await submitAgentFeedback(report, env, send)).toEqual({ status: 'sent', issueNumber: 12 })
    expect(send).toHaveBeenCalledTimes(3)
    expect(send.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1)
  })

  it.each([Response.json([], { status: 200 }), new Response('', { status: 503 })])('keeps unknown deliveries reserved and limits repeated lookups', async (lookup) => {
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(Response.json({ login: 'sdk-bot' }))
      .mockResolvedValueOnce(lookup)
    expect(await submitAgentFeedback(report, env, send)).toEqual({ status: 'unknown' })
    expect(await submitAgentFeedback(report, env, send)).toEqual({ status: 'pending' })
    expect(await submitAgentFeedback(report, env, send)).toEqual({ status: 'pending' })
    expect(send).toHaveBeenCalledTimes(3)
    expect(send.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1)
  })

  it('continues a bounded recovery beyond the first three pages on a later call', async () => {
    const started = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(started)
    const pages: number[] = []
    let body: string
    const send = vi.fn<typeof fetch>(async (url, options) => {
      if (options?.method === 'POST') {
        body = JSON.parse(String(options.body)).body
        throw new Error('response lost')
      }
      const target = new URL(String(url))
      if (target.pathname === '/user') return Response.json({ login: 'sdk-bot' })
      const page = Number(target.searchParams.get('page'))
      pages.push(page)
      if (page < 4) return Response.json(Array.from({ length: 100 }, (_, i) => ({ number: page * 100 + i })))
      return Response.json([{ number: 42, body, user: { login: 'sdk-bot' }, state: 'closed' }])
    })
    expect(await submitAgentFeedback(report, env, send)).toEqual({ status: 'unknown' })
    expect(await submitAgentFeedback(report, env, send)).toEqual({ status: 'pending' })
    expect(pages).toEqual([1, 2, 3])
    clock.mockReturnValue(started + 60_001)
    expect(await submitAgentFeedback(report, env, send)).toEqual({ status: 'sent', issueNumber: 42 })
    expect(pages).toEqual([1, 2, 3, 4])
    expect(send.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1)
  })
})
