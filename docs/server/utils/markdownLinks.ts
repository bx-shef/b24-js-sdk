const DOC_SITES = new Set(['https://b24-ui.bx-shef.by', 'https://b24-js-sdk.bx-shef.by'])
const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:'])

export function prepareHref(value: unknown, rawBaseUrl: string): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const href = value.trim()
  const url = URL.parse(href, 'https://docs.invalid')
  if (!url || !LINK_PROTOCOLS.has(url.protocol)) return null

  if (!url.pathname.startsWith('/docs/') || url.pathname.endsWith('.md')) return href

  const path = url.pathname.replace(/\/$/, '') + '.md'
  if (href.startsWith('/docs/')) return `${rawBaseUrl}${path}${url.search}${url.hash}`
  if (DOC_SITES.has(url.origin) && href.startsWith(`${url.origin}/`)) {
    return `${url.origin}/raw${path}${url.search}${url.hash}`
  }
  return href
}

function markdownDestination(href: string): string {
  // Minimark inserts the destination verbatim between parentheses.
  return href.replaceAll('&', '&amp;').replace(/[\\()[\]<>]/g, '\\$&').replace(/\s/g, encodeURIComponent)
}

// Preserve the children of an unsupported link, including inline formatting.
export function processLinks(nodes: unknown[], rawBaseUrl: string, escapeDestinations = false): unknown[] {
  return nodes.flatMap((node): unknown[] => {
    if (!Array.isArray(node)) return [node]
    const [tag, attrs, ...children] = node
    const content = processLinks(children, rawBaseUrl, escapeDestinations)
    if (tag !== 'a') return [[tag, attrs, ...content]]

    const href = prepareHref(attrs?.href, rawBaseUrl)
    if (href === null) return content
    return [[tag, { ...attrs, href: escapeDestinations ? markdownDestination(href) : href }, ...content]]
  })
}
