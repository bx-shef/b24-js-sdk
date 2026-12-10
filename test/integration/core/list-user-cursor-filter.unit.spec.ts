/**
 * Regression (#223): the caller's own `>cursorIdKey` filter must survive the v2 walk.
 *
 * `callList.make` / `fetchList.make` page with `filter['>ID']` — the same key a
 * caller uses to narrow the result. The walk used to start that key at 0 and so
 * dropped the caller's bound silently: the live skills test
 * (`skills-live.spec.ts`, "a v2 prefix-keyed filter narrows the result set")
 * got back the very row it had filtered out on a real portal.
 *
 * `*.unit.spec.ts` — no portal: a mock `call.make` that honours (or ignores) `>ID`.
 */
import { describe, it, expect } from 'vitest'
import { CallListV2 } from '../../../packages/jssdk/src/core/actions/v2/call-list'
import { FetchListV2 } from '../../../packages/jssdk/src/core/actions/v2/fetch-list'
import { initialCursor } from '../../../packages/jssdk/src/core/actions/_initial-cursor'

type Row = Record<string, string>

function makeLogger() {
  const warnings: string[] = []
  const logger = {
    warning: async (m: string) => warnings.push(m),
    error: async () => {},
    info: async () => {},
    log: async () => {},
    debug: async () => {},
    trace: async () => {}
  }
  return { logger: logger as never, warnings }
}

/**
 * A portal with rows 1…`total`, pages of 50 ascending. It reads the bound from
 * `filterKey` and answers rows under `rowKey` — `ID`/`ID` like crm.contact.list,
 * or `ID` in the request and `id` in the rows like tasks.task.list.
 * `honour: false` ignores the bound — a portal that does not apply the prefix.
 */
function server(opts: { total?: number, filterKey?: string, rowKey?: string, honour?: boolean } = {}) {
  const { total = 7, filterKey = '>ID', rowKey = 'ID', honour = true } = opts
  const filters: Record<string, unknown>[] = []
  const make = async (callOpts: { params: { filter: Record<string, unknown> } }) => {
    filters.push(structuredClone(callOpts.params.filter))
    const after = honour ? Number(callOpts.params.filter[filterKey]) : 0
    const rows: Row[] = Array.from({ length: total }, (_, i) => i + 1)
      .filter(id => id > after)
      .slice(0, 50)
      .map(id => ({ [rowKey]: String(id) }))
    return {
      isSuccess: true,
      getData: () => ({ result: rows }),
      getErrorMessages: () => [],
      errors: []
    } as never
  }
  return { b24: { actions: { v2: { call: { make } } } } as never, filters }
}

async function fetchAll(action: FetchListV2, options: Parameters<FetchListV2['make']>[0]): Promise<string[]> {
  const ids: string[] = []
  for await (const chunk of action.make<Row>(options)) ids.push(...chunk.map(r => r['ID'] ?? r['id']!))
  return ids
}

describe('v2 list walk keeps the caller\'s `>ID`', () => {
  it('callList starts from the caller\'s bound', async () => {
    const { b24, filters } = server()
    const { logger, warnings } = makeLogger()
    const response = await new CallListV2(b24, logger).make<Row>({
      method: 'crm.contact.list',
      params: { filter: { '>ID': 4, 'TYPE_ID': 'CLIENT' } }
    })
    expect(response.isSuccess).toBe(true)
    expect(response.getData()!.map(r => r['ID'])).toEqual(['5', '6', '7'])
    expect(filters[0]).toEqual({ '>ID': 4, 'TYPE_ID': 'CLIENT' })
    expect(warnings).toEqual([])
  })

  it('fetchList starts from the caller\'s bound; a digit string is sent as a number', async () => {
    const { b24, filters } = server()
    const { logger } = makeLogger()
    expect(await fetchAll(new FetchListV2(b24, logger), { method: 'crm.contact.list', params: { filter: { '>ID': '5' } } })).toEqual(['6', '7'])
    expect(filters[0]).toEqual({ '>ID': 5 })
  })

  it('the bound holds across pages with idKey "id" and cursorIdKey "ID" (tasks)', async () => {
    const { b24, filters } = server({ total: 130, rowKey: 'id' })
    const { logger } = makeLogger()
    const response = await new CallListV2(b24, logger).make<Row>({
      method: 'tasks.task.list',
      params: { filter: { '>ID': 10 } },
      idKey: 'id',
      cursorIdKey: 'ID'
    })
    expect(response.getData()!.map(r => Number(r['id']))).toEqual(Array.from({ length: 120 }, (_, i) => i + 11))
    expect(filters.map(f => f['>ID'])).toEqual([10, 60, 110])
  })

  it.each([
    ['abc'], ['0x10'], ['1e3'], [' 5 '], [true], [4.5], ['9007199254740993']
  ])('a bound that is not a whole number (%j) starts from 0 with a warning', async (bound) => {
    for (const walk of ['callList', 'fetchList'] as const) {
      const { b24, filters } = server()
      const { logger, warnings } = makeLogger()
      const params = { filter: { '>ID': bound } }
      const ids = walk === 'callList'
        ? (await new CallListV2(b24, logger).make<Row>({ method: 'crm.contact.list', params })).getData()!.map(r => r['ID'])
        : await fetchAll(new FetchListV2(b24, logger), { method: 'crm.contact.list', params })
      expect(ids).toHaveLength(7)
      expect(filters[0]).toEqual({ '>ID': 0 })
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toContain(`${walk}.make: filter['>ID']`)
    }
  })

  it.each([[0], [-1], ['0'], [undefined]])('a bound of %j means "from the beginning", no warning', async (bound) => {
    const { b24, filters } = server()
    const { logger, warnings } = makeLogger()
    const response = await new CallListV2(b24, logger).make<Row>({ method: 'crm.contact.list', params: { filter: { '>ID': bound } } })
    expect(response.getData()!).toHaveLength(7)
    expect(filters[0]).toEqual({ '>ID': 0 })
    expect(warnings).toEqual([])
  })

  it('without the caller\'s bound the walk starts from 0, as before', async () => {
    const { b24, filters } = server()
    const { logger } = makeLogger()
    const response = await new CallListV2(b24, logger).make<Row>({ method: 'crm.contact.list' })
    expect(response.getData()!).toHaveLength(7)
    expect(filters[0]).toEqual({ '>ID': 0 })
  })

  it('a portal that ignores the bound is reported, not returned as data', async () => {
    // The first page comes back below the caller's bound: the cursor moved backwards.
    const { b24 } = server({ total: 120, honour: false })
    const { logger } = makeLogger()
    await expect(new CallListV2(b24, logger).make<Row>({
      method: 'crm.contact.list',
      params: { filter: { '>ID': 100 } }
    })).rejects.toMatchObject({ code: 'JSSDK_ACTION_CURSOR_WENT_BACKWARDS' })
  })
})

describe('initialCursor', () => {
  it('takes a positive safe integer or a digit string, reports anything else', () => {
    expect(initialCursor({ '>ID': 10 }, '>ID')).toEqual({ value: 10, rejected: false })
    expect(initialCursor({ '>ID': '10' }, '>ID')).toEqual({ value: 10, rejected: false })
    expect(initialCursor({ '>ID': -1 }, '>ID')).toEqual({ value: 0, rejected: false })
    expect(initialCursor({ '>ID': '' }, '>ID')).toEqual({ value: 0, rejected: true })
    expect(initialCursor({ '>ID': null }, '>ID')).toEqual({ value: 0, rejected: true })
    expect(initialCursor({ '>id': 10 }, '>ID')).toEqual({ value: 0, rejected: false })
    expect(initialCursor(undefined, '>ID')).toEqual({ value: 0, rejected: false })
  })

  it('reads only the filter\'s own property, as the request spread does', () => {
    const inherited = Object.create({ '>ID': 99 }) as Record<string, unknown>
    expect(initialCursor(inherited, '>ID')).toEqual({ value: 0, rejected: false })
  })
})
