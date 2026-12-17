import type { OAuthTokenOptions, OAuthTokenPair } from '../types/auth'
import { SdkError } from '../core/sdk-error'
import { bindInstallation } from './installation'

const oauthErrors = [
  'invalid_request', 'invalid_client', 'invalid_grant', 'invalid_scope',
  'insufficient_scope', 'expired_token', 'PAYMENT_REQUIRED'
] as const

type TokenErrorCode = typeof oauthErrors[number] | 'configuration' | 'timeout' | 'transport' | 'response' | 'storage' | 'recovery_required'

/** Deliberately excludes request details, the remote description and the original exception. */
export class OAuthTokenError extends SdkError {
  declare readonly code: TokenErrorCode

  constructor(code: TokenErrorCode, status: number) {
    super({ code, status, description: 'OAuth token operation failed.' })
  }
}

function nonempty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function pair(value: unknown): OAuthTokenPair {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const data = value as Record<string, unknown>
    const raw = data['expires_in']
    const seconds = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw
    if (nonempty(data['access_token']) && nonempty(data['refresh_token'])
      && typeof seconds === 'number' && Number.isSafeInteger(seconds) && seconds > 0) {
      return { ...data, access_token: data['access_token'], refresh_token: data['refresh_token'], expires_in: seconds }
    }
  }
  throw new OAuthTokenError('response', 502)
}

/** Server-only OAuth grants. No automatic replay, including after ambiguous network errors. */
export class B24OAuthTokens {
  readonly #options: OAuthTokenOptions
  readonly #url: string
  readonly #installation?: ReturnType<typeof bindInstallation>

  constructor(options: OAuthTokenOptions) {
    const timeout = options.timeout ?? 30000
    if (!nonempty(options.clientId) || !nonempty(options.clientSecret)
      || !Number.isInteger(timeout) || timeout <= 0 || timeout > 2147483647
      || (options.coordinator && !nonempty(options.coordinator.key))) {
      throw new OAuthTokenError('configuration', 400)
    }
    try {
      const url = new URL(options.server)
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash
        || !['/', '/rest', '/rest/'].includes(url.pathname)) throw new Error('Invalid OAuth origin.')
      if (options.installation !== undefined) {
        this.#installation = bindInstallation(options.installation)
        if (this.#installation.server !== url.origin) throw new OAuthTokenError('configuration', 400)
      }
      this.#url = url.origin + '/oauth/token/'
    } catch {
      throw new OAuthTokenError('configuration', 400)
    }
    this.#options = { ...options, timeout }
  }

  /** Exchange a one-use code and, if coordinated, persist the initial pair under the lock. */
  exchangeCode({ code }: { code: string }): Promise<OAuthTokenPair> {
    return this.#grant('authorization_code', code)
  }

  /** A concurrent worker may already have rotated the presented refresh token. */
  refresh({ refreshToken }: { refreshToken: string }): Promise<OAuthTokenPair> {
    return this.#grant('refresh_token', refreshToken)
  }

  async #grant(grant: 'authorization_code' | 'refresh_token', value: string): Promise<OAuthTokenPair> {
    if (!nonempty(value)) throw new OAuthTokenError('configuration', 400)
    const coordinator = this.#options.coordinator
    if (!coordinator) return this.#request(grant, value)
    const { key, store } = coordinator
    try {
      return await coordinator.lock(key, async () => {
        let previousDigest: string | undefined
        if (grant === 'refresh_token') {
          const current = await store.load(key)
          if (!current) throw new OAuthTokenError('storage', 409)
          if (current.state !== 'ready') throw new OAuthTokenError('recovery_required', 409)
          const saved = this.#validatedPair(current.tokens)
          const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
          previousDigest = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
          if (saved.refresh_token !== value) {
            if (current.previousDigest === previousDigest) return saved
            throw new OAuthTokenError('invalid_grant', 400)
          }
          // Durable before sending: on process death, timeout or lost save,
          // the next worker must not submit the spent token again.
          await store.save(key, { state: 'pending' })
        }
        const next = await this.#request(grant, value)
        try {
          await store.save(key, { state: 'ready', tokens: next, previousDigest })
        } catch {
          throw new OAuthTokenError('recovery_required', 500)
        }
        return next
      })
    } catch (error) {
      if (error instanceof OAuthTokenError) throw error
      throw new OAuthTokenError('storage', 500)
    }
  }

  #validatedPair(value: unknown): OAuthTokenPair {
    const tokens = pair(value)
    try {
      this.#installation?.verify(tokens['client_endpoint'], tokens['server_endpoint'], tokens['member_id'])
    } catch {
      throw new OAuthTokenError('response', 502)
    }
    return tokens
  }

  async #request(grant: 'authorization_code' | 'refresh_token', value: string): Promise<OAuthTokenPair> {
    const { clientId, clientSecret, timeout } = this.#options
    const body = new URLSearchParams({
      grant_type: grant, client_id: clientId, client_secret: clientSecret,
      [grant === 'authorization_code' ? 'code' : 'refresh_token']: value
    })
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeout)
    try {
      const response = await fetch(this.#url, {
        method: 'POST', body, signal: controller.signal, redirect: 'error', credentials: 'omit'
      })
      const data: unknown = await response.json().catch((error: unknown) => {
        if (!response.ok && error instanceof SyntaxError) throw new OAuthTokenError('response', response.status)
        throw error
      })
      if (data && typeof data === 'object' && 'error' in data) {
        const code = oauthErrors.find(item => item === data.error)
        throw new OAuthTokenError(code ?? 'response', response.ok ? 400 : response.status)
      }
      if (!response.ok) throw new OAuthTokenError('response', response.status)
      return this.#validatedPair(data)
    } catch (error) {
      if (error instanceof OAuthTokenError) throw error
      if (controller.signal.aborted) throw new OAuthTokenError('timeout', 504)
      throw new OAuthTokenError(error instanceof SyntaxError ? 'response' : 'transport', 502)
    } finally {
      clearTimeout(timer)
    }
  }
}
