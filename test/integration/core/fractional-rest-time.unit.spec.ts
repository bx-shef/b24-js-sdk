import { describe, expect, it } from 'vitest'
import { ApiVersion, B24Hook, type PayloadTime } from '../../../packages/jssdk/src'

describe('fractional REST timestamps', () => {
  it.each([ApiVersion.v2, ApiVersion.v3])('preserves the time envelope through %s.call.make', async (version) => {
    const client = new B24Hook({ b24Url: 'https://example.bitrix24.com', userId: 1, secret: 'fixture' })
    // Timing fields captured on REST 26.1700.100. The result body is synthetic.
    const time = {
      start: 1798535646.537375,
      finish: 1798535646.695066,
      duration: 0.15769100189208984,
      processing: 0.029272079467773438,
      date_start: '2026-12-29T12:14:06+03:00',
      date_finish: '2026-12-29T12:14:06+03:00'
    } satisfies PayloadTime
    client.getHttpClient(version).ajaxClient.defaults.adapter = async config => ({
      config, status: 200, statusText: 'OK', headers: {}, data: JSON.stringify({ result: [], time })
    })
    try {
      const response = await client.actions[version].call.make({ method: 'catalog.store.list' })
      expect(response.isSuccess).toBe(true)
      expect(response.getData()?.time).toStrictEqual(time)
    } finally {
      client.destroy()
    }
  })
})
