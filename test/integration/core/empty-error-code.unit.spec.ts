/**
 * Fork: (#249) the portal answers a missing record with `{"error":"","error_description":"Not found"}`:
 * the code is empty, the reason is only in the text. The SDK used to treat such a body as "no
 * portal error" and report the transport's `ERR_BAD_REQUEST`, losing "Not found".
 */
import { describe, it, expect, vi } from 'vitest'
import { AxiosError } from 'axios'
import { parseErrorPayload } from '../../../packages/jssdk/src/core/http/parse-error-payload'
import { HttpV2 } from '../../../packages/jssdk/src/core/http/v2'
import { AjaxResult } from '../../../packages/jssdk/src/core/http/ajax-result'
import { AjaxError } from '../../../packages/jssdk/src/core/http/ajax-error'
import type { AuthActions } from '../../../packages/jssdk/src/types/auth'
import type { PayloadTime } from '../../../packages/jssdk/src/types/payloads'

describe('parseErrorPayload: empty v2 code with a text (#249)', () => {
  it('keeps the portal text and falls back only for the code', () => {
    expect(parseErrorPayload({ error: '', error_description: 'Not found' }, 'ERR_BAD_REQUEST', 'Request failed with status code 404'))
      .toEqual({ code: 'ERR_BAD_REQUEST', description: 'Not found', isV3Envelope: false })
  })

  it('still reads a normal v2 error as before', () => {
    expect(parseErrorPayload({ error: 'ACCESS_DENIED', error_description: 'Access denied' }, 'X', 'Y'))
      .toEqual({ code: 'ACCESS_DENIED', description: 'Access denied', isV3Envelope: false })
  })

  it('an empty code with no text is still "no error here"', () => {
    expect(parseErrorPayload({ error: '', error_description: '' }, 'X', 'Y')).toBeUndefined()
    expect(parseErrorPayload({ error: '' }, 'X', 'Y')).toBeUndefined()
  })

  it('a non-string text or a numeric code is not a portal error', () => {
    expect(parseErrorPayload({ error: '', error_description: null }, 'X', 'Y')).toBeUndefined()
    expect(parseErrorPayload({ error: '', error_description: 404 }, 'X', 'Y')).toBeUndefined()
    expect(parseErrorPayload({ error: 0, error_description: 'Something' }, 'X', 'Y')).toBeUndefined()
  })

  it('the "0" code keeps falling back, the text is kept', () => {
    expect(parseErrorPayload({ error: '0', error_description: 'Something' }, 'X', 'Y'))
      .toEqual({ code: 'X', description: 'Something', isV3Envelope: false })
  })
})

describe('empty v2 code with a text — the paths a caller sees (#249)', () => {
  const TIME: PayloadTime = {
    start: 0, finish: 1, duration: 1, processing: 0,
    date_start: '', date_finish: '',
    operating_reset_at: 0, operating: 0
  }

  it('HTTP 404 → AjaxError keeps "Not found", the transport code and the status', () => {
    const notFound = new AxiosError('Request failed with status code 404', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 404,
      statusText: 'Not Found',
      headers: {},
      config: {} as never,
      data: { error: '', error_description: 'Not found' }
    })
    const http = new HttpV2({} as unknown as AuthActions, null, {})
    const error = (http as any)._convertAxiosErrorToAjaxError('r-249', notFound, 'crm.item.get', { entityTypeId: 2, id: 1 }) as AjaxError

    expect(error).toBeInstanceOf(AjaxError)
    expect(error.code).toBe('ERR_BAD_REQUEST')
    expect(error.message).toBe('Not found')
    expect(error.status).toBe(404)
  })

  it('a 200 body with such a pair is an error, not a success', () => {
    const result = new AjaxResult({
      answer: { error: '', error_description: 'Not found', time: TIME } as any,
      query: { method: 'crm.item.get', params: {}, requestId: 'r-249' },
      status: 200
    })
    expect(result.isSuccess).toBe(false)
    expect(result.getErrorMessages()).toEqual(['Not found'])
  })

  it('a v2 batch command with such a pair is reported as failed, with the text', async () => {
    const batchAnswer = new AjaxResult({
      answer: {
        result: {
          result: { 0: { item: { id: 10 } } },
          result_error: { 1: { error: '', error_description: 'Not found' } },
          result_time: { 0: TIME, 1: TIME },
          result_total: {},
          result_next: {}
        },
        time: TIME
      },
      query: { method: 'batch', params: {}, requestId: 'r-249-batch' },
      status: 200
    }) as AjaxResult<any>
    const http = new HttpV2({} as unknown as AuthActions, null, {})
    ;(http as any).call = vi.fn().mockResolvedValue(batchAnswer)

    const result = await http.batch([
      ['crm.item.get', { entityTypeId: 2, id: 10 }],
      ['crm.item.get', { entityTypeId: 2, id: 999999 }]
    ], { isHaltOnError: false })

    expect(result.isSuccess).toBe(false)
    expect(Object.keys(result.getErrorsByKey())).toEqual(['1'])
    expect(result.getErrorsByKey()['1']?.message).toBe('Not found')
  })

  it('a blank text (spaces only) is not a portal error', () => {
    expect(parseErrorPayload({ error: '', error_description: '   ' }, 'X', 'Y')).toBeUndefined()
  })
})
