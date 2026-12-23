import { FilterV3 } from '@bxshefby/b24jssdk'

export interface LikeDemoFixture {
  method: 'tasks.template.list'
  field: 'title'
  pattern: string
  syntheticIds: number[]
  matchingIds: number[]
}

function positiveIds(value: unknown): value is number[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 10
    && value.every(id => Number.isSafeInteger(id) && id > 0)
    && new Set(value).size === value.length
}

export function readLikeDemoFixture(raw: unknown): LikeDemoFixture | undefined {
  let parsed = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw)
    } catch {
      return
    }
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return
  const { method, field, pattern, syntheticIds, matchingIds } = parsed as Record<string, unknown>
  if (method !== 'tasks.template.list' || field !== 'title'
    || typeof pattern !== 'string' || !pattern.trim() || pattern.length > 120
    || !positiveIds(syntheticIds) || !positiveIds(matchingIds)
    || matchingIds.length >= syntheticIds.length || !matchingIds.every(id => syntheticIds.includes(id))) return
  // Nuxt's runtime config is reactive. Pass plain arrays to SDK request snapshots.
  return { method, field, pattern, syntheticIds: [...syntheticIds], matchingIds: [...matchingIds] }
}

export function likeDemoCount(items: unknown, expectedIds: number[]): number | undefined {
  if (!Array.isArray(items) || items.length !== expectedIds.length) return
  const matched = new Set<unknown>()
  for (const item of items) {
    const id: unknown = item?.id
    if (typeof id !== 'number' || !expectedIds.includes(id) || matched.has(id)) return
    matched.add(id)
  }
  return matched.size
}

export function makeLikeDemoParams(fixture: LikeDemoFixture, includeLike = true) {
  return {
    filter: FilterV3.build(
      FilterV3.in('id', fixture.syntheticIds),
      includeLike && FilterV3.like(fixture.field, fixture.pattern)
    ),
    select: ['id'],
    pagination: { limit: fixture.syntheticIds.length }
  }
}
