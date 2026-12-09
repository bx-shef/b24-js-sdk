#!/usr/bin/env node
// Поиск по сайту документации понимает русские запросы из нескольких слов (#231).
//
// Индекс @nuxt/content ищет точную форму слова и требует все слова сразу: «сделок» не находит «сделки».
// Это лечит обёртка withSearchMorphology из @bxshefby/b24ui-nuxt (с 2.21.1). Тест держит подключение:
// убрать обёртку, отдать окну поиска сырой поиск индекса или откатить b24ui ниже 2.21.1 — тест краснеет.
// Само поведение обёртки проверяют тесты b24-ui, где она живёт.
//
// Запуск: node --test scripts/__tests__/docs-search-morphology.test.mjs

import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SEARCH_VUE = resolve(ROOT, 'docs/app/components/search/Search.vue')
const DOCS_PKG = resolve(ROOT, 'docs/package.json')

const source = readFileSync(SEARCH_VUE, 'utf8')
const script = source.slice(source.indexOf('<script'), source.indexOf('</script>'))
const template = source.slice(source.indexOf('<template>'))

test('Search.vue берёт withSearchMorphology из b24-ui', () => {
  assert.match(script, /import\s*\{\s*withSearchMorphology\s*\}\s*from\s*'@bxshefby\/b24ui-nuxt\/utils\/content-search'/)
})

test('окно поиска получает обёрнутый поиск, а не сырой поиск индекса', () => {
  const wrapped = script.match(/const\s+(\w+)\s*=\s*withSearchMorphology\(\s*(\w+)\s*\)/)
  assert.ok(wrapped, 'нет const <имя> = withSearchMorphology(<поиск индекса>)')
  const [, wrappedName, indexName] = wrapped
  assert.match(script, new RegExp(`search:\\s*${indexName}\\b[^}]*\\}\\s*=\\s*useSearchCollection\\(`),
    'обёртка должна принимать search из useSearchCollection')
  const bound = template.match(/:search="(\w+)"/)
  assert.ok(bound, 'у B24ContentSearch нет :search')
  assert.equal(bound[1], wrappedName, 'B24ContentSearch должен получать результат withSearchMorphology')
})

test('docs требует @bxshefby/b24ui-nuxt не ниже 2.21.1 — там появилась обёртка', () => {
  const range = JSON.parse(readFileSync(DOCS_PKG, 'utf8')).dependencies?.['@bxshefby/b24ui-nuxt']
    ?? JSON.parse(readFileSync(DOCS_PKG, 'utf8')).devDependencies?.['@bxshefby/b24ui-nuxt']
  assert.ok(range, 'в docs/package.json нет @bxshefby/b24ui-nuxt')
  const m = range.match(/(\d+)\.(\d+)\.(\d+)/)
  assert.ok(m, `не разобрать версию: ${range}`)
  const [maj, min, patch] = m.slice(1).map(Number)
  const ok = maj > 2 || (maj === 2 && (min > 21 || (min === 21 && patch >= 1)))
  assert.ok(ok, `нижняя граница ${range} ниже 2.21.1`)
})
