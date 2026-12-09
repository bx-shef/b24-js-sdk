/**
 * Атрибуты отрисовки у строчного кода и ссылок не попадают в Markdown-версии страниц (#238):
 * `{className="language-ts-type shiki …"}` и `{rel="[\"nofollow\"]"}` посреди текста.
 *
 * Portal-free (`jsSdk:unit`).
 */
import { describe, it, expect } from 'vitest'
import { stripRenderAttrs } from '../../../docs/server/utils/stripRenderAttrs'

describe('stripRenderAttrs', () => {
  it('строчный код — без className/language/style', () => {
    const p: any[] = ['p', {}, 'Используйте ', ['code', { className: ['language-ts-type', 'shiki'], language: 'ts-type', style: '' }, 'CallListV2.make()'], '.']
    stripRenderAttrs(p)
    expect(p[3]).toEqual(['code', {}, 'CallListV2.make()'])
  })

  it('ссылка — только адрес, rel уходит', () => {
    const p: any[] = ['p', {}, ['ul', {}, ['li', {}, ['a', { href: 'https://example.com/', rel: ['nofollow'], target: '_blank' }, 'док']]]]
    stripRenderAttrs(p)
    expect(p[2][2][2]).toEqual(['a', { href: 'https://example.com/' }, 'док'])
  })

  it('свойства pre (язык и код) не трогаются', () => {
    const pre: any[] = ['pre', { language: 'ts', code: 'const a = 1' }, ['code', { __ignoreMap: '' }, 'const a = 1']]
    stripRenderAttrs(pre)
    expect(pre[1]).toEqual({ language: 'ts', code: 'const a = 1' })
    expect(pre[2][1]).toEqual({ __ignoreMap: '' })
  })

  it('у прочих элементов уходят классы, стили и data-атрибуты, остальные свойства остаются', () => {
    const section: any[] = ['section', { className: ['footnotes'], dataFootnotes: '', id: 'fn' }, ['ol', { style: 'x' }, ['li', { id: 'fn-1' }, 'сноска']]]
    stripRenderAttrs(section)
    expect(section).toEqual(['section', { id: 'fn' }, ['ol', {}, ['li', { id: 'fn-1' }, 'сноска']]])
  })
})
