import { describe, expect, it, vi } from 'vitest'
import { B24Hook } from '../../../packages/jssdk/src'

const client = B24Hook.fromWebhookUrl('https://example.bitrix24.com/rest/1/fixture')
const plan = client.actions.planFromV2
const method = 'department.add'
const params = { NAME: 'Support', PARENT: 12 }
const path = '/humanresources.node.add'
const paths = { [path]: { post: {} } }

describe('REST method migration plans', () => {
  it('prepares a draft only after mapping the v2 parent to a v3 node', () => {
    const resolve = vi.fn(() => 45)
    const result = plan({ method, params: Object.freeze(params) }, paths, resolve)
    expect(resolve).toHaveBeenCalledWith(12)
    expect(result).toEqual({
      status: 'draft',
      matches: [{ method: 'humanresources.node.add', published: true }],
      draft: { method: 'humanresources.node.add', params: { name: 'Support', parentId: 45, type: 'DEPARTMENT' } }
    })
    expect(plan({ method, params }, paths).status).toBe('manual')
  })

  it.each([undefined, -1, 0, 1.5, Number.MAX_SAFE_INTEGER + 1])('refuses invalid resolved parent %s', (id) => {
    expect(plan({ method, params }, paths, () => id)).not.toHaveProperty('draft')
  })

  it.each([{ SORT: 1 }, { UF_HEAD: 4 }, { NAME: ' ' }, { PARENT: '12' }, { PARENT: 0 }, { PARENT: 1.5 }])('never drops or coerces %j', (extra) => {
    const resolve = vi.fn(() => 45)
    expect(plan({ method, params: { ...params, ...extra } }, paths, resolve).status).toBe('manual')
    expect(resolve).not.toHaveBeenCalled()
  })

  it.each([{}, Object.create(paths), { [path]: Object.create({ post: {} }) }, { [path]: { get: {} } }, { [path]: { post: [] } }])('requires an exact own POST operation', (input) => {
    const resolve = vi.fn(() => 45)
    expect(plan({ method, params }, input, resolve).status).toBe('unpublished')
    expect(resolve).not.toHaveBeenCalled()
  })

  it.each([
    ['catalog.storeproduct.list', 'catalog.store.product.list'],
    ['catalog.productProperty.list', 'catalog.product.property.list'],
    ['department.get', 'humanresources.node.list'],
    ['department.fields', 'humanresources.node.field.get'],
    ['department.update', 'humanresources.node.move'],
    ['department.delete', 'humanresources.node.delete']
  ])('keeps %s manual even when published', (v2, v3) => {
    const result = plan({ method: v2 }, { ['/' + v3]: { post: {} } })
    expect(result.status).toBe('manual')
    expect(result.matches).toContainEqual({ method: v3, published: true })
    expect(result).not.toHaveProperty('draft')
  })

  it('distinguishes missing, unrelated and unsupported operations', () => {
    expect(plan({ method: 'catalog.productProperty.list' }, { '/catalog.product.property.field.list': { post: {} } }).status).toBe('unpublished')
    expect(plan({ method: 'department.delete' }, paths)).toEqual({
      status: 'unpublished',
      matches: [{ method: 'humanresources.node.delete', published: false }]
    })
    expect(plan({ method: 'constructor' }, paths).status).toBe('unknown')
  })
})
