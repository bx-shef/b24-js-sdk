import type { VibeContext, VibePage, VibeHandlerOptions } from '../types/vibe'
import { SdkError } from '../core/sdk-error'

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

function failure(status: number) {
  return reply({ error: 'VIBE_REQUEST_FAILED' }, status)
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function context(data: unknown, entities: NonNullable<VibeHandlerOptions['entities']>): VibeContext | null {
  if (!record(data) || data['type'] !== 'oauth_app') return null
  const user = data['currentUser']
  const portal = data['portal']
  const id = record(user) ? user['bitrixUserId'] : undefined
  if (typeof portal !== 'string' || !/^[a-z0-9.-]+$/i.test(portal)
    || (typeof id !== 'string' && typeof id !== 'number') || !/^[1-9]\d*$/.test(String(id))) return null
  const scopes = data['scopes']
  return { portal, bitrixUserId: String(id), entities: Object.keys(entities).filter(name => Array.isArray(scopes) && scopes.includes(entities[name]!.scope)) }
}

function page(data: unknown, meta: unknown, select: readonly string[]): VibePage<Record<string, unknown>[]> | null {
  if (!Array.isArray(data) || !record(meta) || typeof meta['hasMore'] !== 'boolean') return null
  const items = []
  for (const row of data) {
    if (!record(row)) return null
    items.push(Object.fromEntries(select.filter(key => Object.hasOwn(row, key)).map(key => [key, row[key]])))
  }
  return { result: items, hasMore: meta['hasMore'] }
}

/**
 * Mount only behind the trusted VibeCode Gateway which replaces X-Vibe-Authorization.
 * Both reads use the same request-local session. Never retry as the key owner.
 */
export function createVibeHandler({ appKey, entities = {} }: VibeHandlerOptions) {
  if (!/^vibe_app_\S+$/.test(appKey)) {
    throw new SdkError({ code: 'JSSDK_VIBE_APP_KEY_REQUIRED', status: 500 })
  }
  for (const [name, policy] of Object.entries(entities)) {
    if (!/^[a-z][a-z0-9-]*$/.test(name) || !policy.scope || !policy.select.length) {
      throw new SdkError({ code: 'JSSDK_VIBE_INVALID_ENTITY', status: 500 })
    }
  }
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'GET') return failure(405)
    if (request.headers.get('sec-fetch-site') === 'cross-site') return failure(403)
    const authorization = request.headers.get('x-vibe-authorization')
    if (!authorization || !/^Bearer vibe_session_[^\s,]+$/.test(authorization)) return failure(401)
    const params = new URL(request.url).searchParams
    const op = params.get('op')
    const offset = params.get('offset') ?? '0'
    const entity = params.get('entity') ?? ''
    if (op === 'context') {
      if (params.size !== 1) return failure(400)
    } else if (op !== 'search' || !entity || params.size !== (params.has('offset') ? 3 : 2)
      || !/^(?:0|[1-9]\d{0,8})$/.test(offset)) return failure(400)
    if (op === 'search' && !Object.hasOwn(entities, entity)) return failure(403)

    const headers = { 'X-Api-Key': appKey, 'Authorization': authorization, 'Content-Type': 'application/json' }
    const init = { headers, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000) } as const
    try {
      const me = await fetch('https://vibecode.bitrix24.tech/v1/me', init)
      if (!me.ok) return failure(me.status)
      const result: unknown = await me.json()
      if (!record(result) || result['success'] !== true) return failure(502)
      const user = context(result['data'], entities)
      if (!user) return failure(502)
      if (op === 'context') return reply(user)
      if (!user.entities.includes(entity)) return failure(403)
      const { select } = entities[entity]!

      const response = await fetch(`https://vibecode.bitrix24.tech/v1/${entity}/search`, {
        ...init,
        method: 'POST',
        body: JSON.stringify({ select, limit: 20, offset: Number(offset) })
      })
      if (!response.ok) return failure(response.status)
      const payload: unknown = await response.json()
      if (!record(payload) || payload['success'] !== true) return failure(502)
      const value = page(payload['data'], payload['meta'], select)
      return value ? reply(value) : failure(502)
    } catch {
      return failure(init.signal.aborted ? 504 : 502)
    }
  }
}
