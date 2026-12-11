import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { prepareHref, processLinks } from '../../../docs/server/utils/markdownLinks'

const rawBase = 'https://b24-js-sdk.bx-shef.by/raw'
const requireFromDocs = createRequire(new URL('../../../docs/package.json', import.meta.url))

describe('Markdown link targets', () => {
  it.each([
    ['https://example.com/docs/guide', 'https://example.com/docs/guide'],
    ['http://example.com/', 'http://example.com/'],
    ['mailto:docs@example.com', 'mailto:docs@example.com'],
    ['#setup', '#setup'],
    ['../images/setup.png', '../images/setup.png'],
    ['/docs/tools/logger/?mode=debug#setup', `${rawBase}/docs/tools/logger.md?mode=debug#setup`],
    ['/docs/tools/logger.md#setup', '/docs/tools/logger.md#setup'],
    ['https://b24-ui.bx-shef.by/docs/components/card#examples', 'https://b24-ui.bx-shef.by/raw/docs/components/card.md#examples']
  ])('keeps or rewrites the allowed destination %s', (href, expected) => {
    expect(prepareHref(href, rawBase)).toBe(expected)
  })

  it('drops unsupported destinations and keeps the formatted link label', () => {
    expect(prepareHref(' FTP://example.com/guide.md', rawBase)).toBeNull()
    expect(prepareHref('custom:example', rawBase)).toBeNull()

    const paragraph = ['p', {}, 'Открыть ', ['a', { href: 'tel:123' }, ['strong', {}, 'пример']], ' или ', ['a', { href: '#setup' }, 'раздел'], '.']
    expect(processLinks([paragraph], rawBase)).toEqual([
      ['p', {}, 'Открыть ', ['strong', {}, 'пример'], ' или ', ['a', { href: '#setup' }, 'раздел'], '.']
    ])
  })

  it('preserves destinations through Minimark and CommonMark', async () => {
    const { stringify } = await import(requireFromDocs.resolve('minimark/stringify'))
    const requireFromMdc = createRequire(requireFromDocs.resolve('@nuxtjs/mdc'))
    const requireFromRemark = createRequire(requireFromMdc.resolve('remark-parse'))
    const { fromMarkdown } = await import(requireFromRemark.resolve('mdast-util-from-markdown'))
    const href = 'https://example.com/files/report)?a=1&b=2'
    const paragraph = ['p', {}, ['a', { href }, 'Отчёт']]

    const value = processLinks([paragraph], rawBase, true)
    const md = stringify({ type: 'minimark', value }, { format: 'markdown/html' })
    expect(fromMarkdown(md).children[0].children[0]).toMatchObject({ type: 'link', url: href })
    expect(processLinks([paragraph], rawBase)).toEqual([paragraph])
  })
})
