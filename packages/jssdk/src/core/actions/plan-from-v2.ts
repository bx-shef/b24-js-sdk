import type { ActionCallV2 } from './v2/call'

// These are discovery hints, never implicit substitutions or permission to retry.
const candidates = new Map<string, string[]>([
  ['catalog.storeproduct.list', ['catalog.store.product.list']],
  ['catalog.productProperty.list', ['catalog.product.property.list']],
  ['department.add', ['humanresources.node.add']],
  ['department.update', ['humanresources.node.edit', 'humanresources.node.move']],
  ['department.get', ['humanresources.node.list', 'humanresources.node.get']],
  ['department.fields', ['humanresources.node.field.list', 'humanresources.node.field.get']],
  ['department.delete', ['humanresources.node.delete']]
])

function hasPost(paths: Record<string, unknown>, method: string): boolean {
  const path = '/' + method
  const entry = Object.hasOwn(paths, path) && paths[path]
  return !!entry && typeof entry === 'object' && !Array.isArray(entry)
    && Object.hasOwn(entry, 'post') && 'post' in entry && !!entry.post && typeof entry.post === 'object' && !Array.isArray(entry.post)
}

/**
 * Inspect a v2 migration without dispatching either request. A draft still
 * requires review of permissions, effects and response shape on this portal.
 */
export function planFromV2(
  call: Pick<ActionCallV2, 'method' | 'params'>,
  paths: Record<string, unknown>,
  resolveParent?: (departmentId: number) => number | undefined
) {
  const methods = candidates.get(call.method)
  const matches = (methods ?? []).map(method => ({ method, published: hasPost(paths, method) }))
  if (!methods) return { status: 'unknown' as const, matches }
  if (!methods.length) return { status: 'no-equivalent' as const, matches }
  if (!matches.some(match => match.published)) return { status: 'unpublished' as const, matches }
  if (call.method !== 'department.add') return { status: 'manual' as const, matches }

  const params = call.params
  if (!params || !Object.hasOwn(params, 'NAME') || !Object.hasOwn(params, 'PARENT')
    || Reflect.ownKeys(params).length !== 2) return { status: 'manual' as const, matches }
  const { NAME: name, PARENT: parent } = params
  if (typeof name !== 'string' || !name.trim() || typeof parent !== 'number' || !Number.isSafeInteger(parent) || parent <= 0) {
    return { status: 'manual' as const, matches }
  }
  // v2 department IDs and v3 node IDs are not presumed interchangeable.
  const parentId = resolveParent?.(parent)
  if (typeof parentId !== 'number' || !Number.isSafeInteger(parentId) || parentId <= 0) {
    return { status: 'manual' as const, matches }
  }
  return {
    status: 'draft' as const, matches,
    draft: { method: methods[0]!, params: { type: 'DEPARTMENT' as const, name, parentId } }
  }
}
