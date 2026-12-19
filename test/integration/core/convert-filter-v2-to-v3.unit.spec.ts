import { describe, expect, it } from 'vitest'
import type { TypeFilterV2, TypeFilterV3 } from '../../../packages/jssdk/src/'
import { convertFilterV2toV3, SdkError } from '../../../packages/jssdk/src/'

const unsupported = { code: 'JSSDK_FILTER_V2_TO_V3_UNSUPPORTED', status: 400 }

describe('convertFilterV2toV3', () => {
  it('converts comparisons and preserves field names and scalar values', () => {
    const result: TypeFilterV3 = convertFilterV2toV3({
      'ID': 100,
      '=ACTIVE': false,
      '>=amount': 50.5,
      '>responsible.id': 1,
      '<=amount': 200,
      '<createdTime': '2026-12-11',
      '!stageId': 'WON',
      '!=UF_CRM_VALUE': ''
    })
    expect(result).toEqual([
      ['ID', '=', 100], ['ACTIVE', '=', false], ['amount', '>=', 50.5],
      ['responsible.id', '>', 1], ['amount', '<=', 200], ['createdTime', '<', '2026-12-11'],
      ['stageId', '!=', 'WON'], ['UF_CRM_VALUE', '!=', '']
    ])
    expect(convertFilterV2toV3({})).toEqual([])
  })

  it('uses IN and a negated group for the documented membership forms', () => {
    const ids = Object.freeze([1, 2])
    const source = Object.freeze({ 'id': ids, '@status': [1], '!stage': ['WON'], '!@priority': [1, 2] })
    const result = convertFilterV2toV3(source)

    expect(result).toEqual([
      ['id', 'in', [1, 2]],
      ['status', 'in', [1]],
      { logic: 'and', negative: true, conditions: [['stage', 'in', ['WON']]] },
      { logic: 'and', negative: true, conditions: [['priority', 'in', [1, 2]]] }
    ])
    expect(Array.isArray(result[0]) && result[0][2]).not.toBe(ids)
  })

  it('copies membership values from the JSON array indices', () => {
    const ids = [1, 2]
    Object.defineProperty(ids, Symbol.iterator, { value: () => [9].values() })
    expect(convertFilterV2toV3({ '@id': ids })).toEqual([['id', 'in', [1, 2]]])
  })

  it('preserves numeric subgroups and the documented explicit OR logic', () => {
    expect(convertFilterV2toV3({
      '0': { logic: 'OR', 0: { '!=name': '' }, 1: { 'LOGIC': 'AND', '!=lastName': '', '>id': 1 } },
      '@stageId': ['NEW', 'IN_PROCESS']
    })).toEqual([
      {
        logic: 'or',
        conditions: [
          { logic: 'and', conditions: [['name', '!=', '']] },
          { logic: 'and', conditions: [['lastName', '!=', ''], ['id', '>', 1]] }
        ]
      },
      ['stageId', 'in', ['NEW', 'IN_PROCESS']]
    ])
    expect(convertFilterV2toV3({ 'LOGIC': 'OR', '<id': 3, '>id': 9 })).toEqual([
      { logic: 'or', conditions: [['id', '<', 3], ['id', '>', 9]] }
    ])
  })

  it.each<[string, TypeFilterV2]>([
    ['LIKE and NOT LIKE', { '%title': 'search', '!=%name': 'A%' }],
    ['unsupported prefix', { '><id': [1, 9] }],
    ['missing field', { '>=': 1 }],
    ['malformed field', { 'name with spaces': 'A' }],
    ['membership without array', { '@id': 1 }],
    ['empty membership', { '!@id': [] }],
    ['mixed membership', { '@id': [1, '2'] }],
    ['null membership', { '@id': [1, null] }],
    ['sparse membership', { '@id': Array(2) }],
    ['non-finite membership', { '@id': [1, Infinity] }],
    ['explicit equality on an array', { '=id': [1] }],
    ['explicit inequality on an array', { '!=id': [1] }],
    ['range comparison on an array', { '>id': [1, 2] }],
    ['ambiguous false sentinel', { '!name': false }],
    ['non-finite comparison', { '>id': NaN }],
    ['undefined comparison', { id: undefined }],
    ['null comparison', { id: null }],
    ['object operand on a field', { id: { value: 3 } }],
    ['array of nested objects', { id: [{ value: 3 }] }],
    ['array used as group', { 0: [{ id: 1 }] }],
    ['empty nested group', { 0: {} }],
    ['empty explicit group', { logic: 'OR' }],
    ['unknown logical operator', { logic: 'XOR', id: 1 }],
    ['duplicate logical operator', { logic: 'AND', LOGIC: 'OR', id: 1 }],
    ['ambiguous noncanonical numeric key', { '01': { id: 1 } }]
  ])('rejects %s', (_label, filter) => {
    expect(() => convertFilterV2toV3(filter)).toThrow(expect.objectContaining(unsupported))
  })

  it.each(['%', '=%', '%=', '!%', '!=%', '!%='])('rejects nested %s without weakening OR', (prefix) => {
    const filter = { LOGIC: 'OR', 0: { id: 1 }, 1: { [prefix + 'title']: 'A%' } }
    expect(() => convertFilterV2toV3(filter)).toThrow(expect.objectContaining(unsupported))
  })

  it('rejects excessive depth with a typed error but permits reused sibling groups', () => {
    let filter: TypeFilterV2 = { id: 1 }
    expect(convertFilterV2toV3({ 0: filter, 1: filter })).toHaveLength(2)
    for (let i = 0; i < 64; i++) filter = { 0: filter }
    expect(() => convertFilterV2toV3(filter)).toThrow(expect.objectContaining(unsupported))
  })

  it('rejects an unsupported nested condition instead of returning a partial filter', () => {
    const filter = { 0: { logic: 'OR', 0: { id: 1 }, 1: { '%title': 'fixture private operand' } }, status: 2 }
    expect(() => convertFilterV2toV3(filter)).toThrow(SdkError)
    expect(() => convertFilterV2toV3(filter)).toThrow(expect.objectContaining({
      ...unsupported,
      message: expect.not.stringMatching(/fixture private operand|%title/)
    }))
    expect(convertFilterV2toV3({ status: 2 })).toEqual([['status', '=', 2]])
  })

  it('rejects non-record inputs, accessors, and circular groups', () => {
    expect(() => convertFilterV2toV3(new Map() as unknown as TypeFilterV2)).toThrow(expect.objectContaining(unsupported))
    const getter = {
      get id() {
        throw new Error('must not be invoked')
      }
    }
    expect(() => convertFilterV2toV3(getter)).toThrow(expect.objectContaining(unsupported))
    const circular: TypeFilterV2 = {}
    circular[0] = circular
    expect(() => convertFilterV2toV3(circular)).toThrow(expect.objectContaining(unsupported))
  })
})
