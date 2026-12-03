/**
 * Regression: the caller's own `>cursorIdKey` filter must survive the v2 walk.
 *
 * `callList.make` / `fetchList.make` page with `filter['>ID']` — the same key a
 * caller uses to narrow the result. The walk used to start that key at 0 and so
 * dropped the caller's bound silently: the live skills test
 * (`skills-live.spec.ts`, «a v2 prefix-keyed filter narrows the result set")
 * got back the very row it had filtered out on a real portal.
 *
 * `*.unit.spec.ts` — no portal: a mock `call.make` that honours `>ID`.
 */
import { describe, it, expect } from 'vitest'
import { CallListV2 } from '../../../packages/jssdk/src/core/actions/v2/call-list'
import { FetchListV2 } from '../../../packages/jssdk/src/core/actions/v2/fetch-list'
import { initialCursor } from '../../../packages/jssdk/src/core/actions/_initial-cursor'

type Row = { ID: string }

const logger = {
  warning: async () => {},
  error: async () => {},
  info: async () => {},
  log: async () => {},
  debug: async () => {},
  trace: async () => {}
} as never

/** A portal that applies `>ID` like the real one: rows 1…7, ascending. */
function honouringServer() {
  const firstFilters: unknown[] = []
  const make = async (callOpts: { params: { filter: Record<string, unknown> } }) => {
    const filter = callOpts.params.filter
    firstFilters.push(structuredClone(filter))
    const after = Number(filter['>ID'])
    const rows: Row[] = [1, 2, 3, 4, 5, 6, 7].filter(id => id > after).map(id => ({ ID: String(id) }))
    return {
      isSuccess: true,
      getData: () => ({ result: rows }),
      getErrorMessages: () => [],
      errors: []
    } as never
  }
  return { b24: { actions: { v2: { call: { make } } } } as never, firstFilters }
}

describe('v2 list walk keeps the caller\'s `>ID`', () => {
  it('callList starts from the caller\'s bound', async () => {
    const { b24, firstFilters } = honouringServer()
    const response = await new CallListV2(b24, logger).make<Row>({
      method: 'crm.contact.list',
      params: { filter: { '>ID': 4, 'TYPE_ID': 'CLIENT' } }
    })
    expect(response.isSuccess).toBe(true)
    expect(response.getData()!.map(r => r.ID)).toEqual(['5', '6', '7'])
    expect(firstFilters[0]).toEqual({ '>ID': 4, 'TYPE_ID': 'CLIENT' })
  })

  it('fetchList starts from the caller\'s bound', async () => {
    const { b24 } = honouringServer()
    const ids: string[] = []
    for await (const chunk of new FetchListV2(b24, logger).make<Row>({
      method: 'crm.contact.list',
      params: { filter: { '>ID': '5' } }
    })) ids.push(...chunk.map(r => r.ID))
    expect(ids).toEqual(['6', '7'])
  })

  it('without the caller\'s bound the walk starts from 0, as before', async () => {
    const { b24, firstFilters } = honouringServer()
    const response = await new CallListV2(b24, logger).make<Row>({ method: 'crm.contact.list' })
    expect(response.getData()!).toHaveLength(7)
    expect(firstFilters[0]).toEqual({ '>ID': 0 })
  })
})

describe('initialCursor', () => {
  it('takes a positive number or numeric string, otherwise 0', () => {
    expect(initialCursor({ '>ID': 10 }, '>ID')).toBe(10)
    expect(initialCursor({ '>ID': '10' }, '>ID')).toBe(10)
    expect(initialCursor({ '>ID': -1 }, '>ID')).toBe(0)
    expect(initialCursor({ '>ID': '' }, '>ID')).toBe(0)
    expect(initialCursor({ '>ID': 'abc' }, '>ID')).toBe(0)
    expect(initialCursor({ '>ID': null }, '>ID')).toBe(0)
    expect(initialCursor({ '>id': 10 }, '>ID')).toBe(0)
    expect(initialCursor(undefined, '>ID')).toBe(0)
  })
})
