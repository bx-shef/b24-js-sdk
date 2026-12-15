import { Readable } from 'node:stream'
import { Agent } from 'node:https'
import axios from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { B24Hook, SdkError } from '../../../packages/jssdk/src'

const sdk = B24Hook.fromWebhookUrl('https://portal.example.test/rest/1/hook-secret')
const url = 'https://portal.example.test/rest/download.json?auth=file-secret'
const options = { maxBytes: 3 }

describe('portal file download', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it.each([
    'https://portal.example.test.other.test/', 'https://portal.example.test@other.test/',
    'https://someone@portal.example.test/', 'https://portal.example.test:444/',
    'http://portal.example.test/', '//portal.example.test/', 'file:///etc/hosts', 'not a URL'
  ])('rejects %s before any request', async (input) => {
    const send = vi.fn()
    vi.stubGlobal('fetch', send)
    await expect(sdk.tools.download(input, options)).rejects.toMatchObject({ code: 'JSSDK_DOWNLOAD_ORIGIN' })
    expect(send).not.toHaveBeenCalled()
  })

  it.each([0, -1, Infinity, 1.2, NaN])('rejects invalid size %s', async (maxBytes) => {
    await expect(sdk.tools.download(url, { maxBytes })).rejects.toMatchObject({ code: 'JSSDK_DOWNLOAD_OPTIONS' })
  })

  it('accepts the exact limit without forwarding REST credentials', async () => {
    const send = vi.fn().mockResolvedValue(new Response(Uint8Array.of(1, 2, 3)))
    vi.stubGlobal('fetch', send)
    await expect(sdk.tools.download(url, options)).resolves.toEqual(Uint8Array.of(1, 2, 3))
    expect(send).toHaveBeenCalledWith(url, expect.objectContaining({ credentials: 'omit', redirect: 'manual', referrerPolicy: 'no-referrer' }))
    expect(send.mock.calls[0]?.[1].headers).toBeUndefined()
  })

  it('limits actual chunks with a misleading Content-Length', async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(Uint8Array.of(1, 2))
        controller.enqueue(Uint8Array.of(3, 4))
        controller.close()
      }
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(stream, { headers: { 'content-length': '1' } })))
    await expect(sdk.tools.download(url, options)).rejects.toMatchObject({ code: 'JSSDK_DOWNLOAD_SIZE' })
  })

  it.each([301, 302, 307, 308])('does not follow %s', async (status) => {
    const send = vi.fn().mockResolvedValue(new Response(null, { status, headers: { location: url } }))
    vi.stubGlobal('fetch', send)
    await expect(sdk.tools.download(url, options)).rejects.toMatchObject({ code: 'JSSDK_DOWNLOAD_REDIRECT' })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('does not expose a transport exception, even an SDK error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new SdkError({ code: 'test', status: 500, description: url })))
    const error = await sdk.tools.download(url, options).catch(e => e)
    expect(error).toMatchObject({ code: 'JSSDK_DOWNLOAD_TRANSPORT', originalError: undefined })
    expect(JSON.stringify(error) + error.stack).not.toContain('file-secret')
  })

  it('aborts the entire transfer on timeout', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn<typeof fetch>((_, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error(url)))
    })))
    const done = expect(sdk.tools.download(url, { ...options, timeout: 10 })).rejects.toMatchObject({ code: 'JSSDK_DOWNLOAD_TIMEOUT' })
    await vi.advanceTimersByTimeAsync(10)
    await done
  })

  it.each([307, 403])('rejects agent status %s before reading its body', async (status) => {
    const agent = new Agent()
    const body = new Readable({ read() {
      throw new Error('must not read')
    } })
    vi.spyOn(axios, 'getAdapter').mockReturnValue(vi.fn().mockResolvedValue({ status, data: body }))
    await expect(sdk.tools.download(url, { ...options, agent })).rejects.toMatchObject({
      status, code: status === 307 ? 'JSSDK_DOWNLOAD_REDIRECT' : 'JSSDK_DOWNLOAD_HTTP'
    })
    expect(body.destroyed).toBe(true)
    agent.destroy()
  })

  it('forwards a trusted Node agent with redirects and environment proxies disabled', async () => {
    const agent = new Agent()
    const adapter = vi.fn().mockResolvedValue({ status: 200, data: Readable.from([Uint8Array.of(1)]) })
    vi.spyOn(axios, 'getAdapter').mockReturnValue(adapter)
    await expect(sdk.tools.download(url, { ...options, agent })).resolves.toEqual(Uint8Array.of(1))
    expect(adapter).toHaveBeenCalledWith(expect.objectContaining({
      proxy: false, maxRedirects: 0, responseType: 'stream', httpsAgent: agent
    }))
    agent.destroy()
  })
})
