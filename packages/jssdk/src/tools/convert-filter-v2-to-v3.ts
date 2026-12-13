import type { TypeFilterV2 } from '../types/http'
import type { FilterV3Group, FilterV3Node, FilterV3Operator } from './filter-v3'
import { SdkError } from '../core/sdk-error'
import { FilterV3 } from './filter-v3'
import { Type } from './type'

const FIELD_KEY = /^([!<>=@%]*)([a-z_]\w*(?:\.[a-z_]\w*)*)$/i
const GROUP_KEY = /^(?:0|[1-9]\d*)$/
const COMPARISONS = new Map<string, FilterV3Operator>([
  ['', '='], ['=', '='], ['!', '!='], ['!=', '!='],
  ['>', '>'], ['>=', '>='], ['<', '<'], ['<=', '<=']
])
const IN_PREFIXES = new Set(['', '@'])
const NOT_IN_PREFIXES = new Set(['!', '!@'])

function unsupported(reason: string): never {
  throw new SdkError({
    code: 'JSSDK_FILTER_V2_TO_V3_UNSUPPORTED',
    description: `convertFilterV2toV3: ${reason} Keep the original filter in REST v2.`,
    status: 400
  })
}

function isComparable(value: unknown): value is string | number {
  return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
}

function convertCondition(key: string, value: unknown): FilterV3Node {
  const match = FIELD_KEY.exec(key)
  const prefix = match?.[1]
  const field = match?.[2]
  if (prefix === undefined || !field || field.toLowerCase() === 'logic') {
    unsupported('Unsupported field name or operator prefix.')
  }

  if (Array.isArray(value)) {
    const negative = NOT_IN_PREFIXES.has(prefix)
    if (!negative && !IN_PREFIXES.has(prefix)) {
      unsupported('Array operand requires an IN or NOT IN condition.')
    }
    const values: unknown[] = Array.from({ length: value.length }, (_, index) =>
      Object.getOwnPropertyDescriptor(value, index)?.value
    )
    const first = values[0]
    if (!isComparable(first) || !values.every(item => typeof item === typeof first && isComparable(item))) {
      unsupported('Membership requires a non-empty array of strings or finite numbers of one type.')
    }
    const membership = FilterV3.in(field, values)
    return negative ? FilterV3.not(membership) : membership
  }

  const operator = COMPARISONS.get(prefix)
  if (!operator) unsupported('Unsupported operator or missing array for membership.')
  if (!isComparable(value) && !(operator === '=' && typeof value === 'boolean')) {
    unsupported('Comparison requires a string or finite number. Boolean operands require equality.')
  }
  return [field, operator, value]
}

function convertGroup(filter: unknown, ancestors: Set<object>): FilterV3Group {
  if (!Type.isPlainObject(filter)) unsupported('Expected a filter object.')
  if (ancestors.has(filter)) unsupported('Circular filter group.')
  // Keep excessively nested input on the same typed failure path as cycles.
  if (ancestors.size >= 64) unsupported('Filter exceeds 64 group levels.')
  ancestors.add(filter)

  let logic: 'and' | 'or' | undefined
  const conditions: FilterV3Node[] = []
  for (const key of Object.keys(filter)) {
    const descriptor = Object.getOwnPropertyDescriptor(filter, key)
    if (!descriptor || !('value' in descriptor)) unsupported('Filter entries must be data properties.')
    const value: unknown = descriptor.value

    if (key.toLowerCase() === 'logic') {
      const normalized = typeof value === 'string' ? value.toLowerCase() : undefined
      if (logic || (normalized !== 'and' && normalized !== 'or')) unsupported('Expected one AND or OR group operator.')
      logic = normalized
    } else if (GROUP_KEY.test(key) && Number.isSafeInteger(Number(key))) {
      const child = convertGroup(value, ancestors)
      if (!child.conditions.length) unsupported('A nested group must contain at least one condition.')
      conditions.push(child)
    } else {
      conditions.push(convertCondition(key, value))
    }
  }
  ancestors.delete(filter)

  if (logic && !conditions.length) unsupported('A logical group must contain at least one condition.')
  return { logic: logic ?? 'and', conditions }
}

/**
 * Converts an explicit REST v2 filter into REST v3 conditions. Field names and
 * operand values are preserved. The caller chooses the API method and confirms
 * that those fields and values have the same meaning there.
 *
 * @throws {SdkError} `JSSDK_FILTER_V2_TO_V3_UNSUPPORTED` if any part of the
 * filter cannot be converted. This includes substring matches and ambiguous
 * operand or group shapes. No partial filter is returned.
 */
export function convertFilterV2toV3(filter: TypeFilterV2): FilterV3Node[] {
  const group = convertGroup(filter, new Set())
  return group.logic === 'or' ? [group] : group.conditions
}
