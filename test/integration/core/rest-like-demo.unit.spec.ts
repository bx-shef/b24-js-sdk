import { describe, expect, it } from 'vitest'
import { likeDemoCount, makeLikeDemoParams, readLikeDemoFixture } from '../../../playgrounds/nuxt/app/utils/rest-like-demo'

const fixture = {
  method: 'tasks.template.list',
  field: 'title',
  pattern: 'fixture-pattern',
  syntheticIds: [11, 12, 13],
  matchingIds: [11, 12]
} satisfies NonNullable<ReturnType<typeof readLikeDemoFixture>>

describe('read-only LIKE demo', () => {
  it('requires a read method, explicit pattern, and both matching and nonmatching synthetic IDs', () => {
    expect(readLikeDemoFixture(JSON.stringify(fixture))).toEqual(fixture)
    expect(readLikeDemoFixture(fixture)).toEqual(fixture)
    const reactiveFixture = { ...fixture, syntheticIds: new Proxy(fixture.syntheticIds, {}) }
    expect(structuredClone(readLikeDemoFixture(reactiveFixture))).toEqual(fixture)
    expect(readLikeDemoFixture('')).toBeUndefined()
    expect(readLikeDemoFixture(JSON.stringify({ ...fixture, method: 'tasks.template.update' }))).toBeUndefined()
    expect(readLikeDemoFixture(JSON.stringify({ ...fixture, field: '' }))).toBeUndefined()
    expect(readLikeDemoFixture(JSON.stringify({ ...fixture, pattern: '' }))).toBeUndefined()
    expect(readLikeDemoFixture(JSON.stringify({ ...fixture, matchingIds: [11, 12, 13] }))).toBeUndefined()
    expect(readLikeDemoFixture(JSON.stringify({ ...fixture, matchingIds: [11, 14] }))).toBeUndefined()
  })

  it('returns only a count after confirming the exact expected set', () => {
    expect(likeDemoCount([{ id: 12, text: 'hidden' }, { id: 11 }], fixture.matchingIds)).toBe(2)
    expect(likeDemoCount([{ id: 11 }, { id: 13 }], fixture.matchingIds)).toBeUndefined()
    expect(likeDemoCount([{ id: 11 }, { id: 14 }], fixture.matchingIds)).toBeUndefined()
    expect(likeDemoCount([{ id: 11 }, { id: 11 }], fixture.matchingIds)).toBeUndefined()
    expect(likeDemoCount([{ id: 11 }], fixture.matchingIds)).toBeUndefined()
    expect(likeDemoCount([], fixture.matchingIds)).toBeUndefined()
  })

  it('restricts the request to the configured IDs and preserves the exact LIKE pattern', () => {
    expect(makeLikeDemoParams(fixture)).toEqual({
      filter: [['id', 'in', [11, 12, 13]], ['title', 'like', 'fixture-pattern']],
      select: ['id'],
      pagination: { limit: 3 }
    })
    expect(makeLikeDemoParams(fixture, false)).toEqual({
      filter: [['id', 'in', [11, 12, 13]]],
      select: ['id'],
      pagination: { limit: 3 }
    })
    expect(likeDemoCount([{ id: 11 }, { id: 12 }], fixture.syntheticIds)).toBeUndefined()
  })
})
