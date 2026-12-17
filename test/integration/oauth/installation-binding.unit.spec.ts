import { afterEach, describe, expect, it, vi } from 'vitest'
import { B24OAuth, B24OAuthTokens, verifyInstallEvent } from '../../../packages/jssdk/src'
import type { B24OAuthParams, OAuthInstallation, OAuthTokenCoordinator } from '../../../packages/jssdk/src'

const secret = { clientId: 'local.fixture', clientSecret: 'synthetic-secret' }
const cloud: OAuthInstallation = {
  clientEndpoint: 'https://fixture.bitrix24.ru/rest/',
  serverEndpoint: 'https://oauth.bitrix24.tech/rest/',
  memberId: 'fixture-installation'
}
const box: OAuthInstallation = {
  clientEndpoint: 'https://crm.example.test:8443/rest/',
  serverEndpoint: 'https://auth.example.test:8443/rest/',
  memberId: 'fixture-installation'
}
const expires = Math.floor(Date.now() / 1000) + 3600

function auth(installation: OAuthInstallation) {
  return {
    domain: new URL(installation.serverEndpoint).host,
    client_endpoint: installation.clientEndpoint,
    server_endpoint: installation.serverEndpoint,
    member_id: installation.memberId,
    application_token: 'synthetic-app-token',
    access_token: 'synthetic-access',
    refresh_token: 'synthetic-refresh',
    expires: String(expires),
    expires_in: '3600',
    scope: 'crm',
    status: 'L'
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('verifyInstallEvent', () => {
  it.each([cloud, box])('verifies app and administrator on the configured portal', async (installation) => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ result: { CODE: secret.clientId, INSTALLED: true } }))
      .mockResolvedValueOnce(Response.json({ result: { ADMIN: true } }))
    vi.stubGlobal('fetch', fetch)
    await verifyInstallEvent(
      { event: 'ONAPPINSTALL', auth: { ...auth(installation), domain: new URL(installation.clientEndpoint).host } },
      { ...installation, appCode: secret.clientId }
    )
    const portal = new URL(installation.clientEndpoint).origin
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([portal + '/rest/app.info', portal + '/rest/profile'])
    for (const [, options] of fetch.mock.calls) {
      expect(options).toMatchObject({ method: 'POST', redirect: 'error', credentials: 'omit' })
      expect((options?.body as URLSearchParams).get('auth')).toBe('synthetic-access')
    }
  })

  it('refuses an installation with a different identity before contacting the portal', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    await expect(verifyInstallEvent(
      { event: 'ONAPPINSTALL', auth: { ...auth(cloud), member_id: 'different-installation' } },
      { ...cloud, appCode: secret.clientId }
    )).rejects.toMatchObject({ code: 'JSSDK_OAUTH_INSTALLATION_MISMATCH' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each([
    [{ CODE: 'different-app', INSTALLED: true }, true],
    [{ CODE: secret.clientId, INSTALLED: false }, true],
    [{ CODE: secret.clientId, INSTALLED: true }, false]
  ] as const)('requires the installed app and administrator authorization', async (app, admin) => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ result: app }))
      .mockResolvedValueOnce(Response.json({ result: { ADMIN: admin } }))
    vi.stubGlobal('fetch', fetch)
    await expect(verifyInstallEvent(
      { event: 'ONAPPINSTALL', auth: auth(cloud) },
      { ...cloud, appCode: secret.clientId }
    )).rejects.toMatchObject({ code: 'JSSDK_OAUTH_INSTALLATION_MISMATCH' })
  })
})

describe('OAuth against the configured installation', () => {
  it.each([cloud, box])('reuses a saved session and checks its refresh before the persistence callback', async (installation) => {
    const saved: B24OAuthParams = {
      ...installation,
      domain: new URL(installation.serverEndpoint).host,
      applicationToken: 'synthetic-app-token',
      accessToken: 'stored-access',
      refreshToken: 'stored-refresh',
      userId: 1,
      expires,
      expiresIn: 3600,
      scope: 'crm',
      status: 'L'
    }
    const b24 = new B24OAuth(saved, secret, { installation })
    const persist = vi.fn(async () => {})
    b24.setCallbackRefreshAuth(persist)
    expect(b24.auth.getAuthData()).toMatchObject({ access_token: 'stored-access' })
    expect(b24.getTargetOrigin()).toBe(new URL(installation.clientEndpoint).origin)
    b24.setCustomRefreshAuth(async () => ({ ...auth(installation), member_id: 'different-installation' }))
    await expect(b24.auth.refreshAuth()).rejects.toMatchObject({ code: 'JSSDK_OAUTH_INSTALLATION_MISMATCH' })
    expect(persist).not.toHaveBeenCalled()
    expect(b24.auth.getAuthData()).toMatchObject({ access_token: 'stored-access' })
    b24.setCustomRefreshAuth(async () => auth(installation))
    await expect(b24.auth.refreshAuth()).resolves.toMatchObject({ access_token: 'synthetic-access' })
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('verifies the code exchange before persisting the pair and accepts the issuer in domain', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ ...auth(box), client_endpoint: cloud.clientEndpoint }))
      .mockResolvedValueOnce(Response.json(auth(box)))
    vi.stubGlobal('fetch', fetch)
    const coordinator: OAuthTokenCoordinator = {
      key: 'fixture:installation',
      lock: (_key, run) => run(),
      store: { load: async () => null, save: vi.fn(async () => {}) }
    }
    const oauth = new B24OAuthTokens({ ...secret, server: box.serverEndpoint, installation: box, coordinator })
    await expect(oauth.exchangeCode({ code: 'synthetic-code-one' })).rejects.toMatchObject({ code: 'response' })
    expect(coordinator.store.save).not.toHaveBeenCalled()
    await expect(oauth.exchangeCode({ code: 'synthetic-code-two' })).resolves.toMatchObject({
      access_token: 'synthetic-access', member_id: box.memberId, domain: 'auth.example.test:8443'
    })
    expect(coordinator.store.save).toHaveBeenCalledTimes(1)
  })
})

describe('saved pairs with an installation binding', () => {
  const config = { ...secret, server: box.serverEndpoint, installation: box }
  const tokens = { ...auth(box), expires_in: 3600 }

  it('refuses an explicit null binding', () => {
    expect(() => new B24OAuthTokens({ ...config, installation: null as never }))
      .toThrow(expect.objectContaining({ code: 'configuration' }))
  })

  it.each([false, true])('rejects an identity mismatch without saving a ready pair (saved pair is valid: %s)', async (validSaved) => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ ...tokens, member_id: 'different-installation' }))
    vi.stubGlobal('fetch', fetch)
    const coordinator: OAuthTokenCoordinator = {
      key: 'fixture:installation',
      lock: (_key, run) => run(),
      store: {
        load: async () => ({ state: 'ready', tokens: { ...tokens, member_id: validSaved ? box.memberId : 'different-installation' } }),
        save: vi.fn(async () => {})
      }
    }
    const oauth = new B24OAuthTokens({ ...config, coordinator })
    await expect(oauth.refresh({ refreshToken: tokens.refresh_token })).rejects.toMatchObject({ code: 'response' })
    if (validSaved) {
      expect(fetch).toHaveBeenCalledTimes(1)
      expect(coordinator.store.save).toHaveBeenCalledExactlyOnceWith(coordinator.key, { state: 'pending' })
    } else {
      expect(fetch).not.toHaveBeenCalled()
      expect(coordinator.store.save).not.toHaveBeenCalled()
    }
  })
})
