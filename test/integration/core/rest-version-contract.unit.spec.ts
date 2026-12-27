import { AxiosError } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiVersion, B24Hook, crmReadVersion, crmSegment, entityTypeId, FilterV3 } from '../../../packages/jssdk/src'

const missing = 'BITRIX_REST_V3_EXCEPTION_METHODNOTFOUNDEXCEPTION'

function response(data: unknown, status = 200) {
  return { status, statusText: '', headers: {}, config: {} as never, data }
}

describe('opt-in REST v3/v2 contracts', () => {
  let b24: B24Hook
  function setup() {
    b24 = B24Hook.fromWebhookUrl('https://example.bitrix24.com/rest/1/fixture')
    const v3 = vi.spyOn(b24.getHttpClient(ApiVersion.v3).ajaxClient, 'post')
    const v2 = vi.spyOn(b24.getHttpClient(ApiVersion.v2).ajaxClient, 'post')
      .mockResolvedValue(response({ result: 'v2' }))
    return { v2, v3 }
  }
  afterEach(() => {
    b24?.destroy()
    vi.restoreAllMocks()
  })

  const call = {
    method: 'example.node.get', params: { id: 17 },
    v2Fallback: { method: 'example.previous.get', params: { ID: 17 } }
  }
  it('forwards the timeout to each request and allows an explicit v2 override', async () => {
    const { v2, v3 } = setup()
    v3.mockResolvedValue(response({ error: { code: missing, message: 'unknown method' } }))
    await b24.actions.auto.call.make({ ...call, timeout: 7000 })
    await b24.actions.auto.call.make({ ...call, timeout: 7000, v2Fallback: { ...call.v2Fallback, timeout: 2400 } })
    expect(v3.mock.calls[0]?.[2]?.timeout).toBe(7000)
    expect(v2.mock.calls[0]?.[2]).toMatchObject({ timeout: 7000, maxRedirects: 0 })
    expect(v2.mock.calls[1]?.[2]?.timeout).toBe(2400)
  })

  it('never sends v2 when cancelled after the v3 response', async () => {
    const { v2, v3 } = setup()
    const controller = new AbortController()
    v3.mockResolvedValue(response({ error: { code: missing, message: 'unknown method' } }))
    const http = b24.getHttpClient(ApiVersion.v3)
    const original = http.call.bind(http)
    vi.spyOn(http, 'call').mockImplementation(async (...args) => {
      const result = await original(...args)
      controller.abort()
      return result
    })
    await expect(b24.actions.auto.call.make({ ...call, signal: controller.signal }))
      .rejects.toMatchObject({ code: 'JSSDK_CALL_ABORTED' })
    expect(v3).toHaveBeenCalledOnce()
    expect(v2).not.toHaveBeenCalled()
  })

  it.each(['shared', 'fallback'])('cancels a pending v2 request via the %s signal', async (source) => {
    const { v2, v3 } = setup()
    const shared = new AbortController()
    const fallback = new AbortController()
    v3.mockResolvedValue(response({ error: { code: missing, message: 'unknown method' } }))
    v2.mockImplementationOnce(async () => {
      const controller = source === 'shared' ? shared : fallback
      controller.abort()
      return response({ result: 'late' })
    })
    await expect(b24.actions.auto.call.make({
      ...call, signal: shared.signal, v2Fallback: { ...call.v2Fallback, signal: fallback.signal }
    })).rejects.toMatchObject({ code: 'JSSDK_CALL_ABORTED' })
    expect(v2).toHaveBeenCalledOnce()
    expect(v2.mock.calls[0]?.[2]?.signal?.aborted).toBe(true)
  })

  it('does not dispatch an already cancelled v3 call', async () => {
    const { v2, v3 } = setup()
    const controller = new AbortController()
    controller.abort()
    await expect(b24.actions.auto.call.make({ ...call, signal: controller.signal }))
      .rejects.toMatchObject({ code: 'JSSDK_CALL_ABORTED' })
    expect(v3).not.toHaveBeenCalled()
    expect(v2).not.toHaveBeenCalled()
  })

  it('refuses two signals without AbortSignal.any but supports a shared signal', async () => {
    const { v2, v3 } = setup()
    const shared = new AbortController()
    const fallback = new AbortController()
    fallback.signal.addEventListener('abort', event => event.stopImmediatePropagation())
    v3.mockResolvedValue(response({ error: { code: missing, message: 'unknown method' } }))
    const descriptor = Object.getOwnPropertyDescriptor(AbortSignal, 'any')
    try {
      Object.defineProperty(AbortSignal, 'any', { configurable: true, value: undefined })
      await expect(b24.actions.auto.call.make({
        ...call, signal: shared.signal, v2Fallback: { ...call.v2Fallback, signal: fallback.signal }
      })).rejects.toMatchObject({ code: 'JSSDK_CALL_SIGNAL_COMPOSITION_UNSUPPORTED' })
      expect(v2).not.toHaveBeenCalled()
      await b24.actions.auto.call.make({ ...call, signal: shared.signal })
      expect(v2).toHaveBeenCalledOnce()
    } finally {
      if (descriptor) Object.defineProperty(AbortSignal, 'any', descriptor)
      else Reflect.deleteProperty(AbortSignal, 'any')
    }
  })

  it('uses the explicit v2 call only after a structured missing-method error', async () => {
    const { v2, v3 } = setup()
    v3.mockResolvedValue(response({ error: { code: missing, message: 'unknown method' } }))
    const result = await b24.actions.auto.call.make(call)
    expect(result.getData()?.result).toBe('v2')
    expect(v3).toHaveBeenCalledTimes(1)
    expect(v3.mock.calls[0]![2]?.maxRedirects).toBe(0)
    expect(v2.mock.calls[0]![2]?.maxRedirects).toBe(0)
    expect(v2).toHaveBeenCalledTimes(1)
    expect(v2.mock.calls[0]![0]).toContain(call.v2Fallback.method)
    expect(v2.mock.calls[0]![1]).toMatchObject({ ID: 17 })
  })
  it.each([
    [200, 'ACCESS_DENIED'], [200, 'BITRIX_REST_V3_EXCEPTION_ENTITYNOTFOUNDEXCEPTION'],
    [403, missing], [500, missing]
  ] as const)('preserves the original error for %s / %s', async (status, code) => {
    const { v2, v3 } = setup()
    v3.mockResolvedValue(response({ error: { code, message: 'Method not found' } }, status))
    const result = await b24.actions.auto.call.make(call)
    expect(result.isSuccess).toBe(false)
    expect(v2).not.toHaveBeenCalled()
  })
  it('keeps an idempotent request on v3', async () => {
    const { v2, v3 } = setup()
    v3.mockResolvedValue(response({ error: { code: missing, message: 'missing' } }))
    await b24.actions.auto.call.make({ ...call, idempotencyKey: 'fixture-operation' })
    expect(v2).not.toHaveBeenCalled()
  })
  it('keeps an ambiguous portal response on v3', async () => {
    const { v2, v3 } = setup()
    v3.mockResolvedValue(response({ result: { id: 17 }, error: { code: missing, message: 'missing' } }))
    expect((await b24.actions.auto.call.make(call)).isSuccess).toBe(false)
    expect(v2).not.toHaveBeenCalled()
  })
  it('does not replay a write after an ambiguous timeout', async () => {
    const { v2, v3 } = setup()
    v3.mockRejectedValue(new AxiosError('timeout', 'ECONNABORTED'))
    await expect(b24.actions.auto.call.make({
      method: 'example.node.add', v2Fallback: { method: 'example.previous.add' }
    })).rejects.toMatchObject({ code: 'REQUEST_TIMEOUT' })
    expect(v3).toHaveBeenCalledTimes(1)
    expect(v2).not.toHaveBeenCalled()
  })
  it('returns a successful v3 response without a v2 call', async () => {
    const { v2, v3 } = setup()
    v3.mockResolvedValue(response({ result: 'v3' }))
    expect((await b24.actions.auto.call.make(call)).getData()?.result).toBe('v3')
    expect(v2).not.toHaveBeenCalled()
  })
  const listOptions = {
    method: 'demo.row.list', customKeyForResult: 'items', filter: FilterV3.build(FilterV3.eq('active', true)),
    select: ['id'], limit: 3, offset: 6
  }
  it('orders only the list and keeps the signal out of both commands', async () => {
    const { v3 } = setup()
    const order = { title: 'ASC', id: 'DESC' }
    const signal = new AbortController().signal
    v3.mockResolvedValue(response({ result: [{ items: [{ id: 2 }] }, { result: { count: { id: '7' } } }] }))
    const result = await b24.actions.v3.listWithCount.make({ ...listOptions, order, signal })
    expect(result.getData()).toEqual({ items: [{ id: 2 }], count: '7' })
    expect(v3.mock.calls[0]![1]).toEqual([
      expect.objectContaining({ query: { filter: listOptions.filter, select: ['id'], order, pagination: { limit: 3, offset: 6 } } }),
      expect.objectContaining({ query: { filter: listOptions.filter, select: { count: ['id'] } } })
    ])
  })

  it.each(['listWithCount', 'aggregate'] as const)('cancels %s before dispatch and in flight', async (action) => {
    const { v3 } = setup()
    const run = (signal: AbortSignal) => action === 'listWithCount'
      ? b24.actions.v3.listWithCount.make({ ...listOptions, signal })
      : b24.actions.v3.aggregate.make({ method: 'demo.row.aggregate', select: { count: ['id'] }, signal })

    v3.mockResolvedValue(response({ result: {} }))
    const aborted = { code: 'JSSDK_CALL_ABORTED', status: 499 }
    await expect(run(AbortSignal.abort())).rejects.toMatchObject(aborted)
    expect(v3).not.toHaveBeenCalled()

    const controller = new AbortController()
    v3.mockImplementationOnce(() => new Promise(() => {}))
    const pending = run(controller.signal)
    await vi.waitFor(() => expect(v3).toHaveBeenCalledOnce())
    const [, body, config] = v3.mock.calls[0]!
    expect(JSON.stringify(body)).not.toContain('"signal"')
    controller.abort()
    await expect(pending).rejects.toMatchObject(aborted)
    expect(config?.signal?.aborted).toBe(true)
  })

  it.each(['0', '9007199254740993', 12])('keeps count %s distinct from the size of an empty page', async (count) => {
    const { v3 } = setup()
    v3.mockResolvedValue(response({ result: [{ items: [] }, { result: { count: { id: count } } }] }))
    const result = await b24.actions.v3.listWithCount.make(listOptions)
    expect(result.getData()).toEqual({ items: [], count: String(count) })
    expect(v3).toHaveBeenCalledTimes(1)
    const commands = v3.mock.calls[0]![1]
    expect(commands).toEqual([
      expect.objectContaining({ method: 'demo.row.list', query: { filter: listOptions.filter, select: ['id'], pagination: { limit: 3, offset: 6 } } }),
      expect.objectContaining({ method: 'demo.row.aggregate', query: { filter: listOptions.filter, select: { count: ['id'] } } })
    ])
  })
  it('uses CRM items and count(id) by default and rejects other fields before sending', async () => {
    const { v3 } = setup()
    const method = 'crm.deal.list'
    await expect(b24.actions.v3.listWithCount.make({ method, countField: 'title' }))
      .rejects.toMatchObject({ code: 'JSSDK_LIST_WITH_COUNT_OPTIONS' })
    expect(v3).not.toHaveBeenCalled()
    v3.mockResolvedValue(response({ result: [{ items: [{ id: 7 }] }, { result: { count: { id: '2' } } }] }))
    expect((await b24.actions.v3.listWithCount.make({ method, limit: 1 })).getData())
      .toEqual({ items: [{ id: 7 }], count: '2' })
  })
  it('preserves custom count fields for portal extensions', async () => {
    const { v3 } = setup()
    v3.mockResolvedValue(response({ result: [{ items: [] }, { result: { count: { code: '0' } } }] }))
    const result = await b24.actions.v3.listWithCount.make({ method: 'crm.extension.list', countField: 'code' })
    expect(result.getData()).toEqual({ items: [], count: '0' })
  })
  it.each([-1, 1.5, Number.MAX_SAFE_INTEGER + 1, '1e3', ''])('rejects malformed count %s', async (id) => {
    const { v3 } = setup()
    v3.mockResolvedValue(response({ result: [{ items: [] }, { result: { count: { id } } }] }))
    expect((await b24.actions.v3.listWithCount.make(listOptions)).isSuccess).toBe(false)
  })
  it('selects CRM reads by exact POST path and confirmed smart process ID', () => {
    const ids = new Set([1038])
    const paths = {
      '/crm.smartprocess1038.list': { post: {} },
      '/crm.deal.list': { get: {} },
      '/crm.deal.get': { post: {} },
      '/crm.deal.aggregate': { post: {} },
      '/crm.activity.list': { post: {} }
    }
    expect(crmSegment(1038, ids)).toBe('smartprocess1038')
    expect(entityTypeId('smartprocess1038', ids)).toBe(1038)
    expect(entityTypeId('smartprocess01038', ids)).toBeUndefined()
    expect(entityTypeId('smartprocess1038')).toBeUndefined()
    expect(crmReadVersion(1038, 'list', paths)).toBeUndefined()
    expect(crmReadVersion(1038, 'list', paths, ids)).toBe('v3')
    // @ts-expect-error Exercise untyped JavaScript callers.
    expect(crmReadVersion(2, 'delete', paths)).toBeUndefined()
    // @ts-expect-error Exercise untyped JavaScript callers.
    expect(crmReadVersion('other', 'list', paths)).toBeUndefined()
    expect(crmReadVersion(2, 'list', paths)).toBe('v2')
    expect(crmReadVersion(2, 'get', paths)).toBe('v3')
    expect(crmReadVersion(2, 'aggregate', paths)).toBe('v3')
    expect(crmReadVersion(1, 'aggregate', paths)).toBeUndefined()
    expect(crmReadVersion('activity', 'list', paths)).toBe('v3')
    expect(crmReadVersion('address', 'list', paths)).toBe('v2')
    expect(crmReadVersion('requisite', 'get', paths)).toBeUndefined()
  })
  it('fails the combined result when count is missing', async () => {
    const { v3 } = setup()
    v3.mockResolvedValue(response({ result: [{ items: [] }, { result: {} }] }))
    const result = await b24.actions.v3.listWithCount.make(listOptions)
    expect(result.isSuccess).toBe(false)
    expect(result.getData()).toBeNull()
  })
  it('preserves the batch error when the portal refuses an aggregate call', async () => {
    const { v3 } = setup()
    const code = 'BITRIX_REST_V3_EXCEPTION_ACCESSDENIEDEXCEPTION'
    v3.mockResolvedValue(response({ error: { code, message: 'aggregate unavailable' } }))
    const result = await b24.actions.v3.listWithCount.make(listOptions)
    expect(result.isSuccess).toBe(false)
    expect([...result.getErrors()]).toEqual([expect.objectContaining({ code })])
    expect(result.getData()).toBeNull()
  })
  it('maps known standard entities in both directions and leaves unknown CRM types unresolved', () => {
    for (const [id, segment] of [[1, 'lead'], [2, 'deal'], [3, 'contact'], [4, 'company'], [7, 'quote'], [31, 'smartinvoice']] as const) {
      expect(crmSegment(id)).toBe(segment)
      expect(entityTypeId(segment)).toBe(id)
    }
    expect(crmSegment(5)).toBeUndefined()
    expect(crmSegment(177)).toBeUndefined()
    expect(entityTypeId('item')).toBeUndefined()
  })
})
