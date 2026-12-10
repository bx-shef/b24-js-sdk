#!/usr/bin/env node
// Карта проекта docs/project-map.md (#240) не должна расходиться с деревом.
//
// Проверяет то, что можно проверить без сети: версия пакетов в разделе «Где мы» совпадает с package.json,
// а пути в обратных кавычках, похожие на файлы и каталоги репозитория, существуют. Статусы задач
// и возраст штампа сверки остаются за человеком (правило — в шапке карты).
//
// Запуск: node --test scripts/__tests__/project-map.test.mjs

import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const map = readFileSync(resolve(ROOT, 'docs/project-map.md'), 'utf8')
const version = JSON.parse(readFileSync(resolve(ROOT, 'packages/jssdk/package.json'), 'utf8')).version

test('версия пакетов в карте совпадает с packages/jssdk/package.json', () => {
  const row = map.split('\n').find(line => line.startsWith('| Пакеты npm'))
  assert.ok(row, 'в карте нет строки «| Пакеты npm»')
  assert.ok(row.includes(`**${version}**`), `в строке «Пакеты npm» нет **${version}**: ${row}`)
})

test('пути репозитория в карте существуют', () => {
  const missing = []
  // Строки про соседний репозиторий (bx-shef/ecosystem) называют его файлы — их здесь нет.
  const local = map.split('\n').filter(line => !line.includes('bx-shef/ecosystem')).join('\n')
  for (const [, raw] of local.matchAll(/`([^`\s]+)`/g)) {
    const path = raw.replace(/\/$/, '')
    // Путь — то, что начинается с известного каталога верхнего уровня или является файлом в корне.
    const looksLikePath = /^(?:packages|docs|skills|playgrounds|scripts|tools|deploy|\.github|\.sync|\.claude)\//.test(path)
      || /^[A-Z][A-Z_]*\.md$/.test(path)
      || /^\.?[a-z][\w.-]*\.(?:json|ya?ml)$/.test(path)
    if (!looksLikePath || /[*<>]/.test(path)) continue
    if (!existsSync(resolve(ROOT, path)) && !existsSync(resolve(ROOT, '.github/workflows', path))) missing.push(raw)
  }
  assert.deepEqual(missing, [], `в карте есть несуществующие пути: ${missing.join(', ')}`)
})
