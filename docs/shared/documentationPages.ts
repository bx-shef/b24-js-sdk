type DocPage = {
  path: string
  extension: string
  stem: string
  title?: string
  navigation?: unknown
}

export function isDocPage(page: Pick<DocPage, 'path' | 'extension'>): boolean {
  return page.extension === 'md' && !!page.path && !page.path.split('/').some(segment => segment.startsWith('.'))
}

function stemOrder(stem: string) {
  const name = stem.split('/').pop() ?? ''
  const prefix = /^(\d+)\./.exec(name)
  return [prefix ? Number(prefix[1]) : Number.MAX_SAFE_INTEGER, name] as const
}

function byStem(a: DocPage, b: DocPage): number {
  const [aNumber, aName] = stemOrder(a.stem)
  const [bNumber, bName] = stemOrder(b.stem)
  return aNumber - bNumber || aName.localeCompare(bName, 'en') || a.stem.localeCompare(b.stem, 'en')
}

export function selectSectionPages<T extends DocPage & { category?: string }>(pages: readonly T[], section: string, category: string): T[] {
  const prefix = `/docs/${section}/`
  return pages.filter(page => isDocPage(page) && page.path.startsWith(prefix) && page.category === category).sort(byStem)
}

export function selectRecipePages<T extends DocPage & { featured?: boolean }>(pages: readonly T[]): T[] {
  const prefix = '/docs/examples/'
  return pages.filter(page => isDocPage(page) && page.path.startsWith(prefix) && page.path !== prefix && !page.featured).sort(byStem)
}

export function pageTitle(page: Pick<DocPage, 'title' | 'navigation' | 'path'>): string {
  const { navigation } = page
  if (navigation && typeof navigation === 'object' && 'title' in navigation && typeof navigation.title === 'string' && navigation.title) {
    return navigation.title
  }
  return page.title ?? page.path
}

export function recipeTitle(title?: string | null): string {
  const text = (title ?? '').replace(/^(Recipe|Рецепт):\s*/, '')
  return text.charAt(0).toUpperCase() + text.slice(1)
}
