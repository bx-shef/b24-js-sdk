import { Result } from '../core/result'
import { SdkError } from '../core/sdk-error'
import type { VibeCallOptions, VibeContext, VibePage, VibeFrameOptions } from '../types/vibe'

function placement(params: URLSearchParams) {
  let options: Record<string, unknown> | null = null
  try {
    const value: unknown = JSON.parse(params.get('placement_options') ?? 'null')
    if (value && typeof value === 'object' && !Array.isArray(value)) options = value as Record<string, unknown>
  } catch {
    // Malformed placement hints must not prevent session initialization.
  }
  return { placement: params.get('placement'), memberId: params.get('member_id'), options }
}

async function read<T>(url: URL): Promise<T> {
  try {
    const response = await fetch(url, {
      mode: 'same-origin',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(20000)
    })
    if (!response.ok) throw new SdkError({ code: 'JSSDK_VIBE_REQUEST_FAILED', status: response.status })
    return await response.json()
  } catch (error) {
    if (error instanceof SdkError) throw error
    throw new SdkError({ code: 'JSSDK_VIBE_UNAVAILABLE', status: 502 })
  }
}

/** VibeCode Entity API and iframe controls. No native REST handshake. */
export class B24VibeFrame {
  readonly capabilities
  /** Untrusted UI hints. Never use for authorization. */
  readonly placement = placement(new URLSearchParams(window.location.search))

  private constructor(private readonly endpoint: URL, readonly context: VibeContext, resize: boolean) {
    this.capabilities = Object.freeze({
      restV2: false, restV3: false, batch: false, openSlider: false, openPath: false,
      entities: Object.freeze(context.entities), resizeWindow: resize && window.parent !== window
    })
  }

  static async initialize(options: VibeFrameOptions): Promise<B24VibeFrame> {
    if (typeof window === 'undefined') throw new SdkError({ code: 'JSSDK_VIBE_BROWSER_REQUIRED', status: 400 })
    let url: URL
    try {
      url = new URL(options.endpoint, window.location.origin)
    } catch {
      throw new SdkError({ code: 'JSSDK_VIBE_INVALID_ENDPOINT', status: 400 })
    }
    if (url.origin !== window.location.origin || url.search || url.hash || url.username || url.password) {
      throw new SdkError({ code: 'JSSDK_VIBE_INVALID_ENDPOINT', status: 400 })
    }
    url.searchParams.set('op', 'context')
    const user = await read<VibeContext>(url)
    if (!user || typeof user.portal !== 'string' || typeof user.bitrixUserId !== 'string' || !Array.isArray(user.entities) || !user.entities.every(name => typeof name === 'string')) {
      throw new SdkError({ code: 'JSSDK_VIBE_INVALID_CONTEXT', status: 502 })
    }
    return new B24VibeFrame(url, user, options.placementResizeEnabled === true)
  }

  readonly actions = {
    vibecode: {
      call: {
        make: <T = unknown>(options: VibeCallOptions) => this.call<T>(options)
      }
    }
  } as const

  private async call<T>({ method, params = {} }: VibeCallOptions): Promise<Result<VibePage<T>>> {
    const { offset = 0 } = params
    const entity = /^([a-z][a-z0-9-]*)\.search$/.exec(method)?.[1]
    if (!entity || Object.keys(params).some(key => key !== 'offset')
      || !Number.isInteger(offset) || offset < 0 || offset > 999999999) {
      return Result.fail(new SdkError({ code: 'JSSDK_VIBE_INVALID_CALL', status: 400 }))
    }
    if (!this.capabilities.entities.includes(entity)) {
      return Result.fail(new SdkError({ code: 'JSSDK_VIBE_ENTITY_DISABLED', status: 403 }))
    }
    const url = new URL(this.endpoint)
    url.searchParams.set('op', 'search')
    url.searchParams.set('entity', entity)
    url.searchParams.set('offset', String(offset))
    try {
      const page = await read<VibePage<T>>(url)
      if (!page || !Array.isArray(page.result) || typeof page.hasMore !== 'boolean') {
        return Result.fail(new SdkError({ code: 'JSSDK_VIBE_INVALID_PAGE', status: 502 }))
      }
      return Result.ok(page)
    } catch (error) {
      if (error instanceof SdkError) return Result.fail(error)
      throw error
    }
  }

  resizeWindow(height: number): void {
    if (!this.capabilities.resizeWindow) throw new SdkError({ code: 'JSSDK_VIBE_RESIZE_DISABLED', status: 400 })
    if (!Number.isFinite(height) || height <= 0) throw new SdkError({ code: 'JSSDK_VIBE_INVALID_HEIGHT', status: 400 })
    window.parent.postMessage({ type: 'vibe:resize', height: Math.ceil(height) }, 'https://vibecode.bitrix24.tech')
  }
}

export function initializeB24VibeFrame(options: VibeFrameOptions): Promise<B24VibeFrame> {
  return B24VibeFrame.initialize(options)
}
