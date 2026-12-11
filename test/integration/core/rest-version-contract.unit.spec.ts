import { AxiosError } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiVersion, B24Hook, crmSegment, entityTypeId, FilterV3 } from '../../../packages/jssdk/src'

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
