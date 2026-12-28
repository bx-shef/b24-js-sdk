import { afterEach, describe, expect, it, vi } from 'vitest'
import { initializeB24VibeFrame } from '../../../packages/jssdk/src/vibe/frame'
import { createVibeHandler } from '../../../packages/jssdk/src/vibe/server'

const origin = 'https://example.test'
const endpoint = '/api/b24'
const appKey = 'vibe_app_test'
const handler = createVibeHandler({ appKey, entities: { deals: { scope: 'crm', select: ['id', 'title'] } } })
function request(query: string, session = 'one') {
  return new Request(origin + endpoint + '?' + query, {
    headers: session ? { 'X-Vibe-Authorization': 'Bearer vibe_session_' + session } : {}
  })
}
function me(scopes = ['crm']) {
  return Response.json({ success: true, data: {
    type: 'oauth_app', currentUser: { bitrixUserId: '42' }, portal: 'portal.example', scopes, secret: appKey
  } })
}
function browser(search = '') {
  const postMessage = vi.fn()
  vi.stubGlobal('window', { location: { origin, search }, parent: { postMessage } })
  return postMessage
}

afterEach(() => vi.unstubAllGlobals())

describe('VibeFrame', () => {
  it('connects through the bridge and sends only height to the wrapper', async () => {
    const post = browser('?placement=CRM_DEAL_DETAIL_TAB&member_id=hint&placement_options=%7B%22ID%22%3A7%7D')
    const upstream = vi.fn().mockResolvedValueOnce(me()).mockResolvedValueOnce(me())
      .mockResolvedValueOnce(Response.json({ success: true, data: [{ id: 1, title: 'Public', secret: appKey }], meta: { hasMore: true } }))
    vi.stubGlobal('fetch', (url: URL | string, init: RequestInit) =>
      typeof url === 'string' ? upstream(url, init) : handler(request(url.search.slice(1))))
    const frame = await initializeB24VibeFrame({ endpoint, placementResizeEnabled: true })
    expect(frame.context).toEqual({ portal: 'portal.example', bitrixUserId: '42', entities: ['deals'] })
    expect(frame.placement).toEqual({ placement: 'CRM_DEAL_DETAIL_TAB', memberId: 'hint', options: { ID: 7 } })
    expect(frame.capabilities.restV2).toBe(false)
    frame.resizeWindow(41.5)
    expect(post).toHaveBeenCalledWith({ type: 'vibe:resize', height: 42 }, 'https://vibecode.bitrix24.tech')
    expect(() => frame.resizeWindow(Infinity)).toThrow()
    const call = frame.actions.vibecode.call
    const invalid = await call.make({ method: 'deals.search', params: { offset: -1 } })
    expect(invalid.isSuccess).toBe(false)
    expect([...invalid.getErrors()]).toMatchObject([{ status: 400 }])
    const response = await call.make<{ id: number, title: string }[]>({ method: 'deals.search', params: { offset: 20 } })
    expect(response.isSuccess).toBe(true)
    expect(response.getData()).toEqual({ result: [{ id: 1, title: 'Public' }], hasMore: true })
    expect(JSON.parse(upstream.mock.calls[2]![1].body)).toEqual({ select: ['id', 'title'], limit: 20, offset: 20 })
  })

  it('returns expired sessions through the SDK Result without retrying', async () => {
    browser()
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ portal: 'portal.example', bitrixUserId: '1', entities: ['deals'] }))
      .mockResolvedValueOnce(new Response('private', { status: 401 }))
    vi.stubGlobal('fetch', fetch)
    const b24 = await initializeB24VibeFrame({ endpoint })
    const response = await b24.actions.vibecode.call.make({ method: 'deals.search' })
    expect(response.isSuccess).toBe(false)
    expect([...response.getErrors()]).toMatchObject([{ status: 401 }])
    expect(response.getErrorMessages().join()).not.toContain('private')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('reads the next offset and accepts an empty final page', async () => {
    browser()
    const offsets: number[] = []
    vi.stubGlobal('fetch', async (url: URL | string, init: RequestInit) => {
      if (url instanceof URL) return handler(request(url.search.slice(1)))
      if (url.endsWith('/me')) return me()
      const { offset } = JSON.parse(String(init.body))
      offsets.push(offset)
      const data = offset === 0 ? [{ id: 1, title: 'First' }] : []
      return Response.json({ success: true, data, meta: { hasMore: offset === 0 } })
    })
    const frame = await initializeB24VibeFrame({ endpoint })
    const first = await frame.actions.vibecode.call.make<{ id: number }[]>({ method: 'deals.search', params: { offset: 0 } })
    expect(first.getData()).toEqual({ result: [{ id: 1, title: 'First' }], hasMore: true })
    const last = await frame.actions.vibecode.call.make({ method: 'deals.search', params: { offset: first.getData()!.result.length } })
    expect(last.getData()).toEqual({ result: [], hasMore: false })
    expect(offsets).toEqual([0, 1])
  })

  it('ignores broken options and disables unconfigured features', async () => {
    browser('?placement_options=broken')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(me()))
    const route = createVibeHandler({ appKey })
    const response = await route(request('op=context'))
    expect(response.headers.get('cache-control')).toContain('no-store')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
    const frame = await initializeB24VibeFrame({ endpoint })
    expect(frame.placement.options).toBeNull()
    expect(() => frame.resizeWindow(10)).toThrow()
    const denied = await frame.actions.vibecode.call.make({ method: 'deals.search' })
    expect([...denied.getErrors()]).toMatchObject([{ status: 403 }])
    await expect(initializeB24VibeFrame({ endpoint: '//other.test' })).rejects.toMatchObject({ status: 400 })
    await expect(initializeB24VibeFrame({ endpoint: 'https://[' })).rejects.toMatchObject({ code: 'JSSDK_VIBE_INVALID_ENDPOINT', status: 400 })
  })

  it('rejects missing sessions and unexpected operations before dispatch', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    expect((await handler(request('op=context', ''))).status).toBe(401)
    for (const query of ['op=batch', 'op=search&entity=deals&offset=-1', 'op=search&entity=deals&filter=all', 'op=context&op=context']) {
      expect((await handler(request(query))).status).toBe(400)
    }
    for (const entity of ['constructor', '../me', 'contacts']) {
      expect((await handler(request('op=search&entity=' + entity))).status).toBe(403)
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('uses the same search contract for another configured entity', async () => {
    const route = createVibeHandler({ appKey, entities: { contacts: { scope: 'crm', select: ['id'] } } })
    const fetch = vi.fn().mockResolvedValueOnce(me()).mockResolvedValueOnce(Response.json({
      success: true, data: [{ id: 7, phone: 'hidden' }], meta: { hasMore: false }
    }))
    vi.stubGlobal('fetch', fetch)
    const response = await route(request('op=search&entity=contacts'))
    expect(fetch.mock.calls[1]![0]).toBe('https://vibecode.bitrix24.tech/v1/contacts/search')
    expect(await response.json()).toEqual({ result: [{ id: 7 }], hasMore: false })
  })

  it.each([401, 403])('does not retry or expose upstream body on %i', async (status) => {
    const fetch = vi.fn().mockResolvedValue(new Response(appKey, { status }))
    vi.stubGlobal('fetch', fetch)
    const response = await handler(request('op=search&entity=deals'))
    expect(response.status).toBe(status)
    expect(await response.text()).not.toContain(appKey)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('isolates concurrent sessions and rechecks CRM access', async () => {
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      const headers = new Headers(init.headers)
      expect(headers.get('X-Api-Key')).toBe(appKey)
      const token = headers.get('Authorization')
      if (url.endsWith('/me')) return me(token === 'Bearer vibe_session_one' ? ['crm'] : [])
      expect(token).toBe('Bearer vibe_session_one')
      return Response.json({ success: true, data: [], meta: { hasMore: false } })
    })
    vi.stubGlobal('fetch', fetch)
    const results = await Promise.all(['one', 'two'].map(session => handler(request('op=search&entity=deals', session))))
    expect(results.map(r => r.status)).toEqual([200, 403])
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it('returns each employee’s own records when both sessions have CRM scope', async () => {
    const sessions = ['Bearer vibe_session_one', 'Bearer vibe_session_two']
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const employee = sessions.indexOf(new Headers(init.headers).get('Authorization')!) + 1
      expect(employee).toBeGreaterThan(0)
      if (url.endsWith('/me')) {
        return Response.json({ success: true, data: {
          type: 'oauth_app', currentUser: { bitrixUserId: employee }, portal: 'portal.example', scopes: ['crm']
        } })
      }
      return Response.json({ success: true, data: [{ id: employee }], meta: { hasMore: false } })
    })
    await Promise.all(['one', 'two'].map(async (session, index) => {
      const info = await handler(request('op=context', session))
      expect(await info.json()).toMatchObject({ bitrixUserId: String(index + 1) })
      const items = await handler(request('op=search&entity=deals', session))
      expect(await items.json()).toEqual({ result: [{ id: index + 1 }], hasMore: false })
    }))
  })

  it('treats HTTP 200 with a business error as a failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(me())
      .mockResolvedValueOnce(Response.json({ success: false, error: appKey })))
    const response = await handler(request('op=search&entity=deals'))
    expect(response.status).toBe(502)
    expect(await response.text()).not.toContain(appKey)
  })
})
