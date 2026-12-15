import { afterEach, describe, expect, it, vi } from 'vitest'
import { B24OAuthTokens, OAuthTokenError, type OAuthTokenCoordinator, type OAuthTokenPair, type OAuthTokenRecord } from '../../../packages/jssdk/src'

const config = { server: 'https://oauth.example.test/rest/', clientId: 'fixture', clientSecret: 'private-fixture' }
const tokens = { access_token: 'new-access', refresh_token: 'new-refresh', expires_in: 3600 }
const refresh = { refreshToken: 'old-refresh' }

function coordinatorWith(initial: OAuthTokenPair | null) {
  let current: OAuthTokenRecord | null = initial ? { state: 'ready', tokens: initial } : null
  let done = Promise.resolve()
  const coordinator: OAuthTokenCoordinator = {
    key: 'app:portal:user',
    lock: (_key, run) => {
      const result = done.then(run)
      done = result.then(() => {}, () => {})
      return result
    },
    store: {
      async load() { return current },
      async save(_key, next) { current = next }
    }
  }
  return coordinator
}

describe('server OAuth grants', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })
  it('posts a code in the body and stores the initial pair', async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ ...tokens, expires_in: '3600' }))
    vi.stubGlobal('fetch', send)
    const coordinator = coordinatorWith(null)
    const client = new B24OAuthTokens({ ...config, coordinator })
    await expect(client.exchangeCode({ code: 'a&b' })).resolves.toEqual(tokens)
    expect(await coordinator.store.load(coordinator.key)).toEqual({ state: 'ready', tokens })
    expect(send).toHaveBeenCalledWith('https://oauth.example.test/oauth/token/', expect.objectContaining({
      method: 'POST', redirect: 'error', credentials: 'omit'
    }))
    expect(Object.fromEntries(send.mock.calls[0]![1]!.body as URLSearchParams)).toEqual({
      grant_type: 'authorization_code', code: 'a&b', client_id: config.clientId, client_secret: config.clientSecret
    })
    expect(JSON.stringify(client)).toBe('{}')
  })

  it('rotates once across clients, reloading inside the shared lock', async () => {
    const coordinator = coordinatorWith({ ...tokens, refresh_token: refresh.refreshToken })
    const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json(tokens))
    vi.stubGlobal('fetch', send)
    const clients = [1, 2].map(() => new B24OAuthTokens({ ...config, coordinator }))
    expect(await Promise.all(clients.map(client => client.refresh(refresh)))).toEqual([tokens, tokens])
    expect(send).toHaveBeenCalledTimes(1)
    expect(Object.fromEntries(send.mock.calls[0]![1]!.body as URLSearchParams)).toMatchObject({
      grant_type: 'refresh_token', refresh_token: refresh.refreshToken
    })
  })

  it('does not hand out a stored pair for a different refresh token', async () => {
    const coordinator = coordinatorWith(tokens)
    const send = vi.fn()
    vi.stubGlobal('fetch', send)
    await expect(new B24OAuthTokens({ ...config, coordinator }).refresh(refresh)).rejects.toMatchObject({ code: 'invalid_grant' })
    expect(send).not.toHaveBeenCalled()
  })

  it.each(['save', 'transport'])('blocks a second worker after ambiguous %s failure', async (failure) => {
    const coordinator = coordinatorWith({ ...tokens, refresh_token: refresh.refreshToken })
    const save = coordinator.store.save
    coordinator.store.save = async (key, record) => {
      if (record.state === 'ready') throw new Error('unavailable')
      await save(key, record)
    }
    const send = failure === 'save'
      ? vi.fn().mockResolvedValue(Response.json(tokens))
      : vi.fn().mockRejectedValue(new Error('connection lost'))
    vi.stubGlobal('fetch', send)
    const clients = [1, 2].map(() => new B24OAuthTokens({ ...config, coordinator }))
    const results = await Promise.allSettled(clients.map(client => client.refresh(refresh)))
    expect(results[0]).toMatchObject({ status: 'rejected', reason: { code: failure === 'save' ? 'recovery_required' : 'transport' } })
    expect(results[1]).toMatchObject({ status: 'rejected', reason: { code: 'recovery_required' } })
    expect(await coordinator.store.load(coordinator.key)).toEqual({ state: 'pending' })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('preserves the HTTP status for an HTML error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>error</html>', { status: 503 })))
    await expect(new B24OAuthTokens(config).refresh(refresh)).rejects.toMatchObject({ status: 503, code: 'response' })
  })

  it('never refreshes a removed session', async () => {
    const send = vi.fn()
    vi.stubGlobal('fetch', send)
    const client = new B24OAuthTokens({ ...config, coordinator: coordinatorWith(null) })
    await expect(client.refresh(refresh)).rejects.toMatchObject({ code: 'storage' })
    expect(send).not.toHaveBeenCalled()
  })

  it.each(['invalid_grant', 'expired_token', 'invalid_client', 'private-fixture'])('sanitizes error %s', async (error) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error, error_description: config.clientSecret }, { status: 400 })))
    const failure = await new B24OAuthTokens(config).refresh(refresh).catch(e => e)
    expect(failure).toBeInstanceOf(OAuthTokenError)
    expect(failure.code).toBe(error === config.clientSecret ? 'response' : error)
    expect(JSON.stringify(failure)).not.toContain(config.clientSecret)
    expect(failure.originalError).toBeUndefined()
  })

  it.each(['http://invalid.test', 'https://user@invalid.test', 'https://invalid.test/other', 'https://invalid.test/?key=test'])('refuses %s', (server) => {
    expect(() => new B24OAuthTokens({ ...config, server })).toThrow(OAuthTokenError)
  })

  it('aborts on timeout without replay', async () => {
    vi.useFakeTimers()
    const send = vi.fn<typeof fetch>((_, opts) => new Promise((_resolve, reject) => {
      opts?.signal?.addEventListener('abort', () => reject(new Error(config.clientSecret)))
    }))
    vi.stubGlobal('fetch', send)
    const result = new B24OAuthTokens({ ...config, timeout: 10 }).refresh(refresh)
    const check = expect(result).rejects.toMatchObject({ code: 'timeout', status: 504 })
    await vi.advanceTimersByTimeAsync(10)
    await check
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('does not persist an incomplete response', async () => {
    const coordinator = coordinatorWith(null)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ access_token: 'only' })))
    await expect(new B24OAuthTokens({ ...config, coordinator }).exchangeCode({ code: 'fixture' }))
      .rejects.toMatchObject({ code: 'response' })
    expect(await coordinator.store.load(coordinator.key)).toBeNull()
  })

  it('reports failed persistence without exposing the store error or replaying', async () => {
    const coordinator = coordinatorWith(null)
    coordinator.store.save = async () => {
      throw new Error(config.clientSecret)
    }
    const send = vi.fn().mockResolvedValue(Response.json(tokens))
    vi.stubGlobal('fetch', send)
    await expect(new B24OAuthTokens({ ...config, coordinator }).exchangeCode({ code: 'fixture' }))
      .rejects.toMatchObject({ code: 'recovery_required', originalError: undefined })
    expect(send).toHaveBeenCalledTimes(1)
  })
})
