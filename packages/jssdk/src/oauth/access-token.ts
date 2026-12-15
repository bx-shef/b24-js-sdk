import type { AuthActions, AuthData, B24AccessTokenParams } from '../types/auth'
import { ApiVersion } from '../types/b24'
import { AjaxError } from '../core/http/ajax-error'
import { SdkError } from '../core/sdk-error'
import { isBrowserLikeRuntime } from '../tools/environment'
import { OAuthProfile } from './profile'

function validToken(token: unknown): token is string {
  return typeof token === 'string' && token.length > 0 && /^[\x21-\x7E]+$/.test(token)
}

/** No secret or OAuth server is held here. Only the application can renew access. */
export class AccessTokenAuth extends OAuthProfile implements AuthActions {
  readonly #origin: string
  readonly #host: string
  readonly #refresh: () => Promise<string>
  #access: string
  #pending?: Promise<AuthData>

  constructor(params: B24AccessTokenParams) {
    super()
    if (isBrowserLikeRuntime()) {
      throw new SdkError({ code: 'JSSDK_OAUTH_ACCESS_OPTIONS', description: 'External access tokens require a server runtime.', status: 400 })
    }
    try {
      const endpoint = new URL(params.clientEndpoint)
      if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash
        || !['/rest/', '/rest'].includes(endpoint.pathname)
        || !validToken(params.accessToken) || typeof params.refresh !== 'function') {
        throw new Error('Invalid credentials.')
      }
      this.#origin = endpoint.origin
      this.#host = endpoint.host
      this.#access = params.accessToken
      this.#refresh = params.refresh
    } catch {
      throw new SdkError({ code: 'JSSDK_OAUTH_ACCESS_OPTIONS', description: 'Expected an HTTPS REST endpoint, an access token and a refresh function.', status: 400 })
    }
  }

  getAuthData(): AuthData {
    // As with webhook auth, the AuthData contract requires these fields.
    // Zero means the SDK does not own the expiration clock.
    return {
      access_token: this.#access, domain: this.#host, member_id: this.#host,
      expires: 0, expires_in: 0, refresh_token: ''
    }
  }

  getUpdatedAuth(rejected: AuthData): AuthData | undefined {
    return rejected.access_token === this.#access ? undefined : this.getAuthData()
  }

  refreshAuth(): Promise<AuthData> {
    this.#pending ??= Promise.resolve().then(async () => {
      try {
        const next = await this.#refresh()
        if (!validToken(next)) throw new Error('Invalid access token.')
        this.#access = next
        return this.getAuthData()
      } catch {
        // A callback can throw credentials. Do not keep the exception, even as cause.
        throw new AjaxError({ code: 'JSSDK_OAUTH_ACCESS_REFRESH_FAILED', status: 401, description: 'External access token refresh failed.' })
      } finally {
        this.#pending = undefined
      }
    })
    return this.#pending
  }

  getUniq(prefix: string): string {
    return prefix + '_' + this.#host
  }

  getTargetOrigin(): string {
    return this.#origin
  }

  getTargetOriginWithPath(): Map<ApiVersion, string> {
    return new Map([[ApiVersion.v2, this.#origin + '/rest'], [ApiVersion.v3, this.#origin + '/rest/api']])
  }
}
