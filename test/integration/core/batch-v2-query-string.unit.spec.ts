import { describe, expect, it } from 'vitest'
import * as qs from 'qs-esm'
import { stringifyQuery } from '../../../packages/jssdk/src/core/interaction/batch/processing/v2/query-string'

// #198: своя строка запроса batch v2 вместо qs-esm — результат должен совпадать байт в байт
const cases: Record<string, unknown>[] = [
  {},
  { id: 1 },
  { entityTypeId: 2, select: ['id', 'title'], filter: { '>=opportunity': 50000, '!stageId': ['WON', 'LOSE'], '%title': 'ООО «Ромашка»' } },
  { fields: { TITLE: 'a&b=c?d#e', COMMENTS: 'tab\tline\nquote\'"(x)*!~-._' }, params: { REGISTER_SONET_EVENT: 'Y' } },
  { order: { id: 'DESC' }, start: -1, flag: true, off: false, empty: '', nothing: null, skipped: undefined },
  { deep: { a: { b: { c: [1, { d: 2 }, [3, 4]] } } } },
  { emptyArr: [], emptyObj: {}, mixed: [null, undefined, 0, ''] },
  { 'key with space': 'v', 'ключ': 'значение', 'k[0]': 'brackets' },
  { date: new Date(Date.UTC(2026, 11, 3, 10, 20, 30, 456)) },
  { emoji: '😀 €', big: 1e21, neg: -0.5 },
  { buf: Buffer.from('ab'), map: new Map([['a', 1]]), set: new Set([1]) },
  { shared: [{ a: 1 }, { a: 1 }] },
  { big: 10n, typed: new Uint8Array([1, 2]), json: { toJSON: () => 'x', v: 1 } },
  { dates: [new Date(0), { at: new Date(86_400_000) }] }
]

describe('stringifyQuery (batch v2)', () => {
  for (const [index, input] of cases.entries()) {
    it(`совпадает с qs.stringify: случай ${index}`, () => {
      expect(stringifyQuery(input)).toBe(qs.stringify(input))
    })
  }
})

it('одиночная половина суррогатной пары — U+FFFD, без исключения', () => {
  expect(stringifyQuery({ a: 'x\uD800y', b: 'z\uDC00' })).toBe('a=x%EF%BF%BDy&b=z%EF%BF%BD')
})

it('циклическая ссылка — понятная TypeError, а не переполнение стека', () => {
  const a: Record<string, unknown> = { x: 1 }
  a.self = a
  expect(() => stringifyQuery({ a })).toThrow(TypeError)
  expect(() => qs.stringify({ a })).toThrow()
})

it('один объект в двух местах — не цикл', () => {
  const shared = { id: 1 }
  expect(stringifyQuery({ a: shared, b: [shared] })).toBe(qs.stringify({ a: shared, b: [shared] }))
})
