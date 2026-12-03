/**
 * Адреса документации со слешем на конце ведут на адрес без слеша (docs/app/middleware/trailing-slash.global.ts):
 * пункты левого меню построены без слеша, и иначе текущий пункт не подсвечивался.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, it, expect } from 'vitest'
import { docsPathWithoutTrailingSlash } from '../../../docs/app/utils/trailing-slash'

const root = resolve(__dirname, '../../..')

describe('docsPathWithoutTrailingSlash', () => {
  it('срезает слеш у страниц документации', () => {
    expect(docsPathWithoutTrailingSlash('/docs/actions/batch/')).toBe('/docs/actions/batch')
    expect(docsPathWithoutTrailingSlash('/docs/actions/batch//')).toBe('/docs/actions/batch')
  })

  it('не трогает адрес без слеша, главную и не-документацию', () => {
    expect(docsPathWithoutTrailingSlash('/docs/actions/batch')).toBeNull()
    expect(docsPathWithoutTrailingSlash('/')).toBeNull()
    expect(docsPathWithoutTrailingSlash('/releases/')).toBeNull()
    expect(docsPathWithoutTrailingSlash('/raw/docs/actions/batch.md')).toBeNull()
  })

  it('оставляет пути правил redirect', () => {
    expect(docsPathWithoutTrailingSlash('/docs/getting-started/ai/', ['/docs/getting-started/ai/'])).toBeNull()
  })

  it('список правил в middleware совпадает с redirect в nuxt.config', () => {
    const config = readFileSync(resolve(root, 'docs/nuxt.config.ts'), 'utf8')
    const fromConfig = [...config.matchAll(/'(\/docs\/[^']*)':\s*\{\s*redirect:/g)].map(m => m[1]).sort()
    const middleware = readFileSync(resolve(root, 'docs/app/middleware/trailing-slash.global.ts'), 'utf8')
    const fromMiddleware = [...middleware.matchAll(/'(\/docs\/[^']*)'/g)].map(m => m[1]).sort()
    expect(fromConfig.length).toBeGreaterThan(0)
    expect(fromMiddleware).toEqual(fromConfig)
  })
  it('middleware: 301 без replace, query и hash сохраняются', () => {
    const middleware = readFileSync(resolve(root, 'docs/app/middleware/trailing-slash.global.ts'), 'utf8')
    const call = middleware.match(/navigateTo\(([\s\S]*?)\)\s*\n/)?.[1] ?? ''
    expect(call).toMatch(/query: to\.query/)
    expect(call).toMatch(/hash: to\.hash/)
    expect(call).toMatch(/redirectCode: 301/)
    // replace внутри middleware превращает push в replace: «Назад» терял предыдущую страницу
    expect(call).not.toMatch(/replace/)
  })
})

function walk(dir: string, exts: RegExp, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, exts, out)
    else if (exts.test(name)) out.push(full)
  }
  return out
}

describe('ссылки документации — без слеша на конце, как пункты меню', () => {
  it('ни одной ссылки /docs/…/ в docs/content и docs/app', () => {
    const files = [
      ...walk(resolve(root, 'docs/content'), /\.(?:md|ya?ml)$/),
      ...walk(resolve(root, 'docs/app'), /\.(?:vue|ts)$/).filter(f => !f.includes('middleware'))
    ]
    const bad: string[] = []
    // Компоненты, которые сами дописывают слеш к пути страницы (PagesList давал 40 страниц-заглушек при generate)
    for (const file of files.filter(f => f.endsWith('.vue'))) {
      if (/\bwithTrailingSlash\(/.test(readFileSync(file, 'utf8'))) bad.push(`${file.slice(root.length + 1)}: withTrailingSlash()`)
    }
    const patterns = [
      /\]\((\/docs\/[^)\s#]*\/)(?:#[^)\s]*)?\)/g, // [текст](/docs/…/)
      /^\s*to:\s*(\/docs\/\S*\/)\s*$/gm, // to: /docs/…/
      /(?:to|href)(?::|\s*=)\s*['"](\/docs\/[^'"#]*\/)(?:#[^'"]*)?['"]/g // to="/docs/…/", to: '/docs/…/#якорь'
    ]
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      for (const re of patterns) for (const m of text.matchAll(re)) bad.push(`${file.slice(root.length + 1)}: ${m[1]}`)
    }
    expect(bad).toEqual([])
  })
})
