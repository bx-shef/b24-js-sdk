import { describe, expect, it } from 'vitest'
import { isDocPage, pageTitle, recipeTitle, selectRecipePages, selectSectionPages } from '../../../docs/shared/documentationPages'

describe('documentation pages', () => {
  it('includes Markdown pages and excludes navigation settings and other collection files', () => {
    expect(isDocPage({ path: '/docs/examples', extension: 'md' })).toBe(true)
    expect(isDocPage({ path: '/docs/examples/.navigation', extension: 'yml' })).toBe(false)
    expect(isDocPage({ path: '/docs/examples/.navigation', extension: 'md' })).toBe(false)
    expect(isDocPage({ path: '/docs/examples/settings', extension: 'json' })).toBe(false)
  })

  it('filters a section by category and orders the result by numeric prefix and name', () => {
    const pages = [
      { path: '/docs/tools/last', stem: 'tools/last', extension: 'md', category: 'tools' },
      { path: '/docs/tools/tenth', stem: 'tools/10.tenth', extension: 'md', category: 'tools' },
      { path: '/docs/tools/best', stem: 'tools/2.best', extension: 'md', category: 'tools' },
      { path: '/docs/tools/another', stem: 'tools/2.another', extension: 'md', category: 'tools' },
      { path: '/docs/tools/other', stem: 'tools/3.other', extension: 'md', category: 'security' },
      { path: '/docs/getting-started/tools', stem: 'getting-started/2.tools', extension: 'md', category: 'tools' },
      { path: '/docs/tools/.navigation', stem: 'tools/.navigation', extension: 'yml', category: 'tools' }
    ]

    expect(selectSectionPages(pages, 'tools', 'tools').map(page => page.path)).toEqual([
      '/docs/tools/another', '/docs/tools/best', '/docs/tools/tenth', '/docs/tools/last'
    ])
    expect(selectSectionPages(pages, 'tools', 'missing')).toEqual([])
    expect(pages[0]?.path).toBe('/docs/tools/last')
  })

  it('lists recipes in order without the introduction, featured recipes or navigation settings', () => {
    const pages = [
      { path: '/docs/examples/tenth', stem: 'examples/10.tenth', extension: 'md' },
      { path: '/docs/examples/featured', stem: 'examples/1.featured', extension: 'md', featured: true },
      { path: '/docs/examples/.navigation', stem: 'examples/.navigation', extension: 'yml' },
      { path: '/docs/examples', stem: 'examples/0.index', extension: 'md' },
      { path: '/docs/examples/', stem: 'examples/0.index', extension: 'md' },
      { path: '/docs/examples/second', stem: 'examples/2.second', extension: 'md' }
    ]

    expect(selectRecipePages(pages).map(page => page.path)).toEqual(['/docs/examples/second', '/docs/examples/tenth'])
  })

  it('uses the navigation title for cards and removes the recipe prefix', () => {
    const page = { path: '/docs/tools/logger', title: 'Logger' }
    expect(pageTitle({ ...page, navigation: { title: 'Журнал' } })).toBe('Журнал')
    expect(pageTitle({ ...page, navigation: false })).toBe('Logger')
    expect(pageTitle({ path: page.path })).toBe(page.path)
    expect(recipeTitle('Рецепт: подключение SDK')).toBe('Подключение SDK')
    expect(recipeTitle('Recipe: error handling')).toBe('Error handling')
  })
})
