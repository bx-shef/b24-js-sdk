/**
 * Адреса документации со слешем на конце ведут на адрес без слеша (docs/app/middleware/trailing-slash.global.ts):
 * пункты левого меню построены без слеша, и иначе текущий пункт не подсвечивался.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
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
})
