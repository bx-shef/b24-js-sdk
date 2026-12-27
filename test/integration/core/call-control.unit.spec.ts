import { AxiosError } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiVersion, B24Hook, RestrictionManager } from '../../../packages/jssdk/src'

function client(restrictionManager?: RestrictionManager) {
  const b24 = B24Hook.fromWebhookUrl('https://example.test/rest/1/fixture', { restrictionManager })
  const v2 = vi.spyOn(b24.getHttpClient(ApiVersion.v2).ajaxClient, 'post')
  const v3 = vi.spyOn(b24.getHttpClient(ApiVersion.v3).ajaxClient, 'post')
  const response = { status: 200, data: { result: { id: 1 } }, headers: {}, statusText: '', config: {} as never }
  v2.mockResolvedValue(response)
  v3.mockResolvedValue(response)
  return { b24, v2, v3 }
}

describe('per-call controls', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it.each([ApiVersion.v2, ApiVersion.v3])('isolates timeout and signal on %s', async (version) => {
    const ctx = client()
    const call = ctx.b24.actions[version].call
    const signal = new AbortController().signal
    await call.make({ method: 'demo.get', timeout: 120000, signal })
    await call.make({ method: 'demo.get' })
    const [first, second] = ctx[version].mock.calls
    expect(first?.[2]).toMatchObject({ timeout: 120000, signal: expect.any(AbortSignal) })
    expect(second?.[2]?.timeout).toBeUndefined()
    expect(second?.[2]?.signal).toBeUndefined()
    expect(ctx.b24.getHttpClient(version).ajaxClient.defaults.timeout).toBe(30000)
  })

  it('preserves idempotency and does not send a pre-aborted request', async () => {
    const { b24, v3 } = client()
    const call = b24.actions.v3.call
    const controller = new AbortController()
    controller.abort('private reason')
    await expect(call.make({ method: 'demo.add', signal: controller.signal }))
      .rejects.toMatchObject({ code: 'JSSDK_CALL_ABORTED', message: expect.not.stringContaining('private') })
    expect(v3).not.toHaveBeenCalled()
    await call.make({ method: 'demo.add', timeout: 1500, idempotencyKey: 'fixture' })
    expect(v3.mock.calls[0]?.[2]).toMatchObject({ timeout: 1500, headers: { 'Idempotency-Key': 'fixture' } })
  })

  it.each([0, -1, 1.5, Infinity, 2147483648])('refuses invalid timeout %s', async (timeout) => {
    const { b24, v2 } = client()
    await expect(b24.actions.v2.call.make({ method: 'demo.get', timeout })).rejects.toMatchObject({ code: 'JSSDK_CALL_INVALID_TIMEOUT' })
    expect(v2).not.toHaveBeenCalled()
  })

  it('shares one bucket between clients and versions and drops an expired waiter', async () => {
    vi.useFakeTimers()
    const manager = new RestrictionManager({ rateLimit: { burstLimit: 1, drainRate: 1, adaptiveEnabled: false } })
    const first = client(manager)
    const second = client(manager)
    await first.b24.actions.v2.call.make({ method: 'demo.get' })
    const blocked = second.b24.actions.v3.call.make({ method: 'demo.get', timeout: 50 })
    const done = expect(blocked).rejects.toMatchObject({ code: 'REQUEST_TIMEOUT' })
    await vi.advanceTimersByTimeAsync(50)
    await done
    await vi.advanceTimersByTimeAsync(2000)
    expect(second.v3).not.toHaveBeenCalled()
    await second.b24.actions.v3.call.make({ method: 'demo.get' })
    expect(second.v3).toHaveBeenCalledTimes(1)
  })

  it.each(['call', 'aggregate', 'listWithCount'] as const)('stops %s during backoff and prevents a retry', async (action) => {
    vi.useFakeTimers()
    const manager = new RestrictionManager({ maxRetries: 3 })
    vi.spyOn(manager, 'handleError').mockResolvedValue(5000)
    const { b24, v2, v3 } = client(manager)
    const post = action === 'call' ? v2 : v3
    post.mockRejectedValueOnce(new AxiosError('network failure', 'ECONNRESET'))
    const controller = new AbortController()
    const { signal } = controller
    const run = {
      call: () => b24.actions.v2.call.make({ method: 'demo.get', signal }),
      aggregate: () => b24.actions.v3.aggregate.make({ method: 'demo.row.aggregate', select: { count: ['id'] }, signal }),
      listWithCount: () => b24.actions.v3.listWithCount.make({ method: 'demo.row.list', signal })
    }
    const pending = run[action]()
    await vi.advanceTimersByTimeAsync(1)
    expect(manager.handleError).toHaveBeenCalledOnce()
    controller.abort()
    await expect(pending).rejects.toMatchObject({ code: 'JSSDK_CALL_ABORTED' })
    await vi.advanceTimersByTimeAsync(6000)
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('leaves a shared 401 refresh running for the other call only', async () => {
    vi.useFakeTimers()
    const manager = new RestrictionManager({})
    const rate = vi.spyOn(manager, 'checkRateLimit')
    const { b24, v2 } = client(manager)
    const auth = b24.auth.getAuthData()
    if (!auth) throw new Error('expected fixture auth')
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const refresh = vi.spyOn(b24.auth, 'refreshAuth').mockImplementation(async () => {
      await held
      return auth
    })
    const expired = new AxiosError('expired', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 401, statusText: 'expired', headers: {}, config: {} as never, data: { error: 'expired_token', error_description: 'expired' }
    })
    v2.mockRejectedValueOnce(expired).mockRejectedValueOnce(expired)
    const controller = new AbortController()
    const cancelled = b24.actions.v2.call.make({ method: 'demo.cancel', signal: controller.signal })
    const other = b24.actions.v2.call.make({ method: 'demo.keep' })
    await vi.advanceTimersByTimeAsync(1)
    expect(v2).toHaveBeenCalledTimes(2)
    expect(refresh).toHaveBeenCalledOnce()
    controller.abort()
    await expect(cancelled).rejects.toMatchObject({ code: 'JSSDK_CALL_ABORTED' })
    release()
    expect((await other).isSuccess).toBe(true)
    expect(rate).toHaveBeenCalledTimes(3)
    expect(v2).toHaveBeenCalledTimes(3)
    expect(v2.mock.calls[2]?.[0]).toContain('demo.keep')
  })

  it('observes cancellation even if an earlier listener stops propagation', async () => {
    const controller = new AbortController()
    controller.signal.addEventListener('abort', event => event.stopImmediatePropagation())
    const { b24, v2 } = client()
    const pending = b24.actions.v2.call.make({ method: 'demo.get', signal: controller.signal })
    controller.abort('private reason')
    await expect(pending).rejects.toMatchObject({ code: 'JSSDK_CALL_ABORTED' })
    expect(v2).not.toHaveBeenCalled()
  })

  it('aborts a pending transport and never replays it', async () => {
    vi.useFakeTimers()
    const { b24, v3 } = client()
    v3.mockImplementationOnce((_url, _payload, config) => new Promise((_resolve, reject) => {
      config?.signal?.addEventListener?.('abort', () => reject(new AxiosError('cancelled', 'ERR_CANCELED')))
    }))
    const pending = b24.actions.v3.call.make({ method: 'demo.add', timeout: 10 })
    const done = expect(pending).rejects.toMatchObject({ code: 'REQUEST_TIMEOUT' })
    await vi.advanceTimersByTimeAsync(10)
    await done
    expect(v3.mock.calls[0]?.[2]?.signal?.aborted).toBe(true)
    await vi.advanceTimersByTimeAsync(30000)
    expect(v3).toHaveBeenCalledTimes(1)
  })
})
