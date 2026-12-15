#!/usr/bin/env node
// Fixture tests for scripts/check-docs-raw-md.mjs (#238).
//
// Run with: node --test scripts/__tests__/check-docs-raw-md.test.mjs

import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import test from 'node:test'
import assert from 'node:assert/strict'
import { collectBlockChildren, replaceWithPageList } from '../../docs/server/utils/markdownBlocks.ts'

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'check-docs-raw-md.mjs')
const requireFromDocs = createRequire(new URL('../../docs/package.json', import.meta.url))

function run(pages, llmsFull) {
  const root = mkdtempSync(join(tmpdir(), 'raw-md-'))
  try {
    mkdirSync(join(root, 'raw', 'docs'), { recursive: true })
    for (const [name, text] of Object.entries(pages)) writeFileSync(join(root, 'raw', 'docs', name), text)
    if (llmsFull !== undefined) writeFileSync(join(root, 'llms-full.txt'), llmsFull)
    const r = spawnSync(process.execPath, [SCRIPT], { env: { ...process.env, DOCS_RAW_ROOT: root }, encoding: 'utf8' })
    return { code: r.status, out: r.stdout + r.stderr }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

const clean = '# Страница\n\nВызов `call.make()` и [ссылка](https://example.com/).\n\n1. **Пункт:**\n\n```ts\nconst a = 1\n```\n\n2. Ещё пункт.\n'

test('чистая страница проходит', () => {
  const { code, out } = run({ 'a.md': clean }, clean)
  assert.equal(code, 0, out)
})

test('атрибуты подсветки у строчного кода — ошибка', () => {
  const { code, out } = run({ 'a.md': 'Текст `x`{className="language-ts-type shiki" language="ts-type" style=""}.\n' })
  assert.equal(code, 1)
  assert.match(out, /a\.md:1: render attributes/)
})

test('rel у ссылки — ошибка, и в llms-full.txt тоже', () => {
  const { code, out } = run({ 'a.md': clean }, '[док](https://x/){rel="[\\"nofollow\\"]"}\n')
  assert.equal(code, 1)
  assert.match(out, /llms-full\.txt:1: link attributes/)
})

test('className на HTML-элементе (сноски) — ошибка', () => {
  const { code, out } = run({ 'a.md': '<section className="[\\"footnotes\\"]" dataFootnotes="">\n' })
  assert.equal(code, 1)
  assert.match(out, /HTML element/)
})

test('нераскрытый pages-list — ошибка', () => {
  const { code, out } = run({ 'a.md': '<pages-list section="actions" category="missing"></pages-list>\n' })
  assert.equal(code, 1)
  assert.match(out, /raw\/docs\/a\.md:1: an empty or unexpanded documentation list/)
})

test('после преобразования пустые вложенные списки остаются видимы проверке сборки', async () => {
  const { stringify } = await import(requireFromDocs.resolve('minimark/stringify'))
  const emptySection = ['pages-list', { section: 'actions', category: 'missing' }]
  const emptyRecipes = ['recipe-catalog', {}]
  replaceWithPageList(emptySection, [])
  replaceWithPageList(emptyRecipes, [])
  const value = collectBlockChildren([['div', {}, emptySection, ['p', {}, 'Рецепты'], ['steps', {}, emptyRecipes]]])
  const doc = { type: 'minimark', value }
  const { code, out } = run({ 'a.md': stringify(doc, { format: 'markdown/html' }) }, stringify(doc, { format: 'markdown/mdc' }))
  assert.equal(code, 1)
  assert.match(out, /raw\/docs\/a\.md:1: an empty or unexpanded documentation list/)
  assert.match(out, /llms-full\.txt:1: an empty or unexpanded documentation list/)
  assert.match(out, /4 problem\(s\) in 2 file\(s\)/)
})

test('раскрытые ссылки раздела проходят проверку', () => {
  const { code, out } = run({ 'a.md': '## Действия\n\n- [Вызов метода](/raw/docs/actions/call.md)\n' })
  assert.equal(code, 0, out)
})

test('ограждение кода, приклеенное к пункту списка, — ошибка', () => {
  const { code, out } = run({ 'a.md': '1. **Пункт:**```ts\nconst a = 1\n```\n' })
  assert.equal(code, 1)
  assert.match(out, /glued/)
})

test('className внутри блока кода — не ошибка', () => {
  const { code, out } = run({ 'a.md': '```vue\n<div className="x" />\n```\n' })
  assert.equal(code, 0, out)
})

// Те же строки проверяет clear-md.unit.spec.ts для gluedFence в clearMD.ts: два предиката не должны разойтись.
test('ограждение в цитате и в пункте списка — правильная разметка', () => {
  const { code, out } = run({ 'a.md': '> Заметка:\n>\n> ```ts\n> const a = 1\n> ```\n\n- ```ts\n  const b = 2\n  ```\n' })
  assert.equal(code, 0, out)
})

test('ограждение, выпавшее из цитаты, — ошибка', () => {
  const { code, out } = run({ 'a.md': '>\n\n```ts\n> const a = 1\n> ```\n' })
  assert.equal(code, 1)
  assert.match(out, /opened outside a quote but closed inside it/)
})

test('строка кода, начинающаяся с `>`, — не ошибка', () => {
  const { code, out } = run({ 'a.md': '```ts\ntype A = ReadonlyArray<\n  string\n>\n```\n' })
  assert.equal(code, 0, out)
})
