import { AxiosError } from 'axios'
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { ApiVersion, B24Hook, type ActionFieldListV3, type AjaxResult, type FieldDescriptorV3, type FieldListResultV3 } from '../../../packages/jssdk/src'

function response(data: unknown, status = 200) {
  return { status, statusText: '', headers: {}, config: {} as never, data }
}

function restError(status: number, code: string) {
  return new AxiosError('HTTP ' + status, 'ERR_BAD_REQUEST', undefined, undefined,
    response({ error: { code, message: 'Unavailable' } }, status))
}

describe('v3.fieldList', () => {
  const method = 'crm.deal.field.list'
  let b24: B24Hook
  function setup() {
    b24 = B24Hook.fromWebhookUrl('https://example.bitrix24.com/rest/1/fixture')
    return vi.spyOn(b24.getHttpClient(ApiVersion.v3).ajaxClient, 'post')
  }
  afterEach(() => {
    b24.destroy()
    vi.restoreAllMocks()
  })

  it('keeps portal types, exact names, capabilities and extensions without pagination', async () => {
    const post = setup()
    const field: FieldDescriptorV3 = {
      name: 'UF_CRM_Custom', type: 'vendorType', title: 'Test', description: null,
      multiple: true, elementType: 'object', filterable: false, sortable: true, editable: false,
      validationRules: [{ name: 'Length', parameters: { max: 255 } }], requiredGroups: null, extra: 42
    }
    post.mockResolvedValue(response({ result: { items: [field] } }))
    const result = await b24.actions.v3.fieldList.make({ method })
    expectTypeOf(result).toEqualTypeOf<AjaxResult<FieldListResultV3>>()
    expectTypeOf(field.name).toEqualTypeOf<string | undefined>()
    expectTypeOf(field.extra).toBeUnknown()
    expect(result.getData()?.result?.items).toEqual([field])
    expect(post).toHaveBeenCalledOnce()
    expect(post.mock.calls[0]![0]).toContain(method)
    expect(post.mock.calls[0]![1]).toEqual({})
  })

  it('projects only requested properties and preserves a partial answer', async () => {
    const post = setup()
    const options = { method, select: ['sortable'], requestId: 'fields' } as const satisfies ActionFieldListV3
    post.mockResolvedValue(response({ result: { items: [{ sortable: false }] } }))
    const result = await b24.actions.v3.fieldList.make(options)
    expect(post.mock.calls[0]![1]).toEqual({ select: ['sortable'] })
    expect(result.getQuery().requestId).toBe('fields')
    expect(result.getData()?.result?.items).toEqual([{ sortable: false }])
  })

  it.each([
    [403, 'BITRIX_REST_V3_EXCEPTION_ACCESSDENIEDEXCEPTION'],
    [404, 'BITRIX_REST_V3_EXCEPTION_METHODNOTFOUNDEXCEPTION'],
    [400, 'BITRIX_REST_V3_EXCEPTION_UNKNOWNDTOPROPERTYEXCEPTION']
  ] as const)('keeps REST error %s %s', async (status, code) => {
    const post = setup()
    post.mockRejectedValue(restError(status, code))
    const result = await b24.actions.v3.fieldList.make({ method })
    expect(result.isSuccess).toBe(false)
    expect([...result.getErrors()]).toEqual([expect.objectContaining({ code })])
    expect(post).toHaveBeenCalledOnce()
  })

  it('rejects a missing OAuth scope', async () => {
    const post = setup()
    const code = 'BITRIX_REST_V3_EXCEPTION_INSUFFICIENTSCOPEEXCEPTION'
    post.mockRejectedValue(restError(403, code))
    await expect(b24.actions.v3.fieldList.make({ method })).rejects.toMatchObject({ code })
    expect(post).toHaveBeenCalledOnce()
  })

  it('rejects unrelated methods before transport', async () => {
    const post = setup()
    // @ts-expect-error A write is not a field metadata method.
    await expect(b24.actions.v3.fieldList.make({ method: 'crm.deal.add' })).rejects.toMatchObject({ code: 'JSSDK_FIELD_LIST_METHOD' })
    expect(post).not.toHaveBeenCalled()
  })

  it('cancels before dispatch and in flight', async () => {
    const post = setup()
    const run = (signal: AbortSignal) => b24.actions.v3.fieldList.make({ method, signal })
    const aborted = { code: 'JSSDK_CALL_ABORTED' }
    await expect(run(AbortSignal.abort())).rejects.toMatchObject(aborted)
    expect(post).not.toHaveBeenCalled()
    post.mockImplementationOnce(() => new Promise(() => {}))
    const controller = new AbortController()
    const pending = run(controller.signal)
    await vi.waitFor(() => expect(post).toHaveBeenCalledOnce())
    controller.abort()
    await expect(pending).rejects.toMatchObject(aborted)
    expect(post.mock.calls[0]![2]?.signal?.aborted).toBe(true)
  })
})
