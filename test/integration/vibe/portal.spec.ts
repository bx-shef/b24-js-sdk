import { expect, it } from 'vitest'
import { createVibeHandler } from '../../../packages/jssdk/src/vibe/server'
import type { VibeContext, VibePage } from '../../../packages/jssdk/src/types/vibe'

// Provision short-lived test sessions on the server. Never echo payloads into CI logs.
const { VIBE_APP_KEY, VIBE_SESSION_A, VIBE_SESSION_B, VIBE_SHARED_ID, VIBE_PRIVATE_ID } = process.env
const enabled = VIBE_APP_KEY && VIBE_SESSION_A && VIBE_SESSION_B && VIBE_SHARED_ID && VIBE_PRIVATE_ID

it.skipIf(!enabled)('keeps two real VibeCode employees’ deal permissions separate', async () => {
  const handle = createVibeHandler({ appKey: VIBE_APP_KEY!, entities: { deals: { scope: 'crm', select: ['id', 'title'] } } })
  async function check(session: string, canReadPrivate: boolean) {
    async function read<T>(query: string): Promise<T> {
      const response = await handle(new Request('https://example.test/api/b24?' + query, {
        headers: { 'X-Vibe-Authorization': 'Bearer ' + session }
      }))
      expect(response.status).toBe(200)
      return response.json()
    }
    const context = await read<VibeContext>('op=context')
    expect(context.entities.includes('deals')).toBe(true)
    const ids = new Set<number>()
    for (let offset = 0; ; offset = ids.size) {
      if (offset >= 200) throw new Error('Use a small test portal with at most 200 deals.')
      const { result: deals, hasMore } = await read<VibePage<{ id: number }[]>>('op=search&entity=deals&offset=' + offset)
      for (const deal of deals) ids.add(deal.id)
      if (!hasMore) break
      expect(ids.size > offset).toBe(true)
    }
    expect(ids.has(Number(VIBE_SHARED_ID))).toBe(true)
    expect(ids.has(Number(VIBE_PRIVATE_ID))).toBe(canReadPrivate)
    return context
  }
  const a = await check(VIBE_SESSION_A!, true)
  const b = await check(VIBE_SESSION_B!, false)
  expect(a.portal === b.portal && a.bitrixUserId !== b.bitrixUserId).toBe(true)
}, 120000)
