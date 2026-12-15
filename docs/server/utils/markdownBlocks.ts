const BLOCK_ELEMENTS = new Set([
  'pre', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li', 'blockquote', 'table', 'hr', 'pages-list', 'recipe-catalog'
])

export function collectBlockChildren(nodes: unknown[]): unknown[] {
  const result: unknown[] = []
  for (const child of nodes) {
    if (typeof child === 'string') {
      if (child.trim()) result.push(['p', {}, child])
    } else if (Array.isArray(child)) {
      if (BLOCK_ELEMENTS.has(child[0])) result.push(child)
      else result.push(...collectBlockChildren(child.slice(2)))
    }
  }
  return result
}

export function replaceWithPageList(node: unknown[], items: unknown[]): void {
  // Empty lists disappear during serialization. Keep their tags for the post-build check.
  if (items.length > 0) node.splice(0, node.length, 'ul', {}, ...items)
}
