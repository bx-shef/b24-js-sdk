/**
 * Fork: (#249) the portal answers a missing record with `{"error":"","error_description":"Not found"}`:
 * the code is empty, the reason is only in the text. The SDK used to treat such a body as "no
 * portal error" and report the transport's `ERR_BAD_REQUEST`, losing "Not found".
 */
import { describe, it, expect } from 'vitest'
import { parseErrorPayload } from '../../../packages/jssdk/src/core/http/parse-error-payload'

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

  it('the "0" code keeps falling back, the text is kept', () => {
    expect(parseErrorPayload({ error: '0', error_description: 'Something' }, 'X', 'Y'))
      .toEqual({ code: 'X', description: 'Something', isV3Envelope: false })
  })
})
