import { AxiosError } from 'axios'
import { describe, expect, it, vi } from 'vitest'
import { ApiVersion, B24OAuth, type B24OAuthOptions, type B24AccessTokenParams } from '../../../packages/jssdk/src'

const clientEndpoint = 'https://portal.example.test/rest/'
const params: B24AccessTokenParams = { clientEndpoint, accessToken: 'access-first', refresh: async () => 'access-next' }
const response = { status: 200, statusText: '', headers: {}, config: {} as never, data: { result: { ADMIN: true } } }
function expired() {
  return new AxiosError('Expired', 'ERR_BAD_REQUEST', undefined, undefined, {
    ...response, status: 401, data: { error: 'expired_token', error_description: 'expired' }
  })
}

describe('B24OAuth.fromAccessToken', () => {
  it('constructs both transports from a typed options object without a secret', async () => {
    const options: B24OAuthOptions = { httpOptions: { timeout: 1234, maxRedirects: 4, proxy: false } }
    const client = B24OAuth.fromAccessToken(params, options)
    expect(client).toBeInstanceOf(B24OAuth)
    expect(client.getTargetOrigin()).toBe('https://portal.example.test')
    for (const version of [ApiVersion.v2, ApiVersion.v3]) {
      const transport = client.getHttpClient(version)
      expect(transport.ajaxClient.defaults).toMatchObject({ timeout: 1234, maxRedirects: 0, proxy: false })
      expect(client.getTargetOriginWithPath().get(version)).toBe(version === ApiVersion.v3 ? clientEndpoint + 'api' : clientEndpoint.slice(0, -1))
    }
    expect(options.httpOptions?.maxRedirects).toBe(4)
    vi.spyOn(client.getHttpClient(ApiVersion.v2).ajaxClient, 'post').mockResolvedValue(response)
    await client.initIsAdmin()
    expect(client.auth.isAdmin).toBe(true)
  })

  it.each(['http://example.test/rest/', 'https://x@example.test/rest/', 'https://example.test/rest/?auth=secret', 'https://example.test/rest/1/secret/'])('refuses untrusted endpoint shape %s', (endpoint) => {
    expect(() => B24OAuth.fromAccessToken({ ...params, clientEndpoint: endpoint }))
      .toThrow(expect.objectContaining({ code: 'JSSDK_OAUTH_ACCESS_OPTIONS', message: expect.not.stringContaining('secret') }))
  })

  it('shares one external refresh for simultaneous v2 and v3 failures', async () => {
    const refresh = vi.fn(async () => 'access-next')
    const client = B24OAuth.fromAccessToken({ ...params, refresh })
    const posts = [ApiVersion.v2, ApiVersion.v3].map(version =>
      vi.spyOn(client.getHttpClient(version).ajaxClient, 'post').mockRejectedValueOnce(expired()).mockResolvedValue(response))
    const results = await Promise.all([client.actions.v2.call.make({ method: 'demo.get' }), client.actions.v3.call.make({ method: 'demo.get' })])
    expect(results.every(result => result.isSuccess)).toBe(true)
    expect(refresh).toHaveBeenCalledOnce()
    for (const post of posts) {
      expect(post).toHaveBeenCalledTimes(2)
      expect(post.mock.calls[0]?.[1]).toMatchObject({ auth: 'access-first' })
      expect(post.mock.calls[1]?.[1]).toMatchObject({ auth: 'access-next' })
    }
    expect(params.accessToken).toBe('access-first')
  })

  it('rejects browser construction before creating a transport', () => {
    vi.stubGlobal('window', { document: {} })
    try {
      expect(() => B24OAuth.fromAccessToken(params)).toThrow(expect.objectContaining({ code: 'JSSDK_OAUTH_ACCESS_OPTIONS' }))
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('reuses the rotated token for a delayed 401 from another transport', async () => {
    const refresh = vi.fn(async () => 'access-next')
    const client = B24OAuth.fromAccessToken({ ...params, refresh })
    let rejectLate!: (error: Error) => void
    const late = new Promise<never>((_, reject) => {
      rejectLate = reject
    })
    const post = vi.spyOn(client.getHttpClient(ApiVersion.v3).ajaxClient, 'post').mockReturnValueOnce(late).mockResolvedValue(response)
    vi.spyOn(client.getHttpClient(ApiVersion.v2).ajaxClient, 'post').mockRejectedValueOnce(expired()).mockResolvedValue(response)
    const slow = client.actions.v3.call.make({ method: 'demo.get' })
    await vi.waitFor(() => expect(post).toHaveBeenCalledOnce())
    await client.actions.v2.call.make({ method: 'demo.get' })
    rejectLate(expired())
    expect((await slow).isSuccess).toBe(true)
    expect(post.mock.calls[1]?.[1]).toMatchObject({ auth: 'access-next' })
    expect(refresh).toHaveBeenCalledOnce()
  })

  it.each(['', 'bad token', 'bad\ntoken'])('refuses invalid access values', (accessToken) => {
    expect(() => B24OAuth.fromAccessToken({ ...params, accessToken })).toThrow(expect.objectContaining({ code: 'JSSDK_OAUTH_ACCESS_OPTIONS' }))
  })

  it('sanitizes failed refresh and permits a later explicit refresh', async () => {
    const refresh = vi.fn().mockRejectedValueOnce(new Error('secret-from-callback')).mockResolvedValue('next')
    const client = B24OAuth.fromAccessToken({ ...params, refresh })
    const post = vi.spyOn(client.getHttpClient(ApiVersion.v2).ajaxClient, 'post').mockRejectedValue(expired())
    const error = await client.actions.v2.call.make({ method: 'demo.add' }).catch(e => e)
    expect(error).toMatchObject({ code: 'JSSDK_OAUTH_ACCESS_REFRESH_FAILED', originalError: undefined })
    expect(JSON.stringify(error)).not.toContain('secret-from-callback')
    expect(post).toHaveBeenCalledOnce()
    expect((await client.auth.refreshAuth()).access_token).toBe('next')
  })

  it('never falls back to internal OAuth when refresh returns an empty token', async () => {
    const client = B24OAuth.fromAccessToken({ ...params, refresh: async () => '' })
    expect(() => client.removeCustomRefreshAuth()).toThrow(expect.objectContaining({ code: 'JSSDK_OAUTH_EXTERNAL_REFRESH' }))
    await expect(client.auth.refreshAuth()).rejects.toMatchObject({ code: 'JSSDK_OAUTH_ACCESS_REFRESH_FAILED' })
    expect(client.auth.getAuthData()).toMatchObject({ access_token: params.accessToken })
  })
})
