#!/usr/bin/env node
// Проверка ссылок на npm-пакеты семейства в документации и навыках (#205): пакет существует,
// и указанной версии (или диапазону) соответствует опубликованная версия. Иначе агент по нашему тексту
// поставит то, чего нет. node scripts/check-npm-refs.mjs [--offline <versions.json>]
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const SOURCES = ['docs/content', 'skills', 'AGENTS.md', 'README.md', 'packages/jssdk/README.md', 'packages/jssdk/README-AI.md', 'packages/jssdk-nuxt/README.md']
const SKIP_DIRS = new Set(['node_modules', '.output', '.nuxt', 'dist'])

/** `@bxshefby/имя@диапазон` в тексте и `"@bxshefby/имя": "диапазон"` в JSON-блоках. Ссылки link:/workspace: и latest — не версии. */
export function findRefs(text) {
  const refs = []
  for (const m of text.matchAll(/@bxshefby\/([a-z0-9-]+)@([\^~]?\d[\w.-]*)/g)) refs.push({ name: `@bxshefby/${m[1]}`, range: m[2] })
  for (const m of text.matchAll(/"@bxshefby\/([a-z0-9-]+)"\s*:\s*"([\^~]?\d[\w.-]*)"/g)) refs.push({ name: `@bxshefby/${m[1]}`, range: m[2] })
  return refs
}

function parse(v) {
  const [core, pre] = v.split('-')
  const [maj, min, pat] = core.split('.').map(Number)
  return { maj, min, pat, pre, parts: core.split('.').length }
}

/** Подмножество semver, которое встречается в текстах: «3», «3.3», «3.3.0», «^3.3.0», «~3.3.0». Пререлизы не подходят к диапазонам. */
export function satisfies(version, range) {
  const v = parse(version)
  if (v.pre) return false
  const op = /^[\^~]/.test(range) ? range[0] : ''
  const r = parse(op ? range.slice(1) : range)
  const ge = v.maj > r.maj || (v.maj === r.maj && (v.min > (r.min || 0) || (v.min === (r.min || 0) && v.pat >= (r.pat || 0))))
  if (op === '^') return ge && (r.maj > 0 ? v.maj === r.maj : v.min === r.min)
  if (op === '~') return ge && v.maj === r.maj && v.min === (r.min || 0)
  if (r.parts === 1) return v.maj === r.maj
  if (r.parts === 2) return v.maj === r.maj && v.min === r.min
  return v.maj === r.maj && v.min === r.min && v.pat === r.pat
}

function files(path) {
  const full = join(root, path)
  let stat
  try {
    stat = statSync(full)
  } catch {
    return []
  }
  if (stat.isFile()) return [path]
  return readdirSync(full, { withFileTypes: true }).flatMap(e => SKIP_DIRS.has(e.name) ? [] : files(join(path, e.name)))
    .filter(f => /\.(md|ts|vue|json)$/.test(f))
}

async function published(name) {
  const res = await fetch(`https://registry.npmjs.org/${name.replace('/', '%2F')}`)
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`npm: ${name} — HTTP ${res.status}`)
  return Object.keys((await res.json()).versions ?? {})
}

async function main() {
  const found = new Map()
  for (const file of SOURCES.flatMap(files)) {
    for (const ref of findRefs(readFileSync(join(root, file), 'utf8'))) {
      const key = `${ref.name}@${ref.range}`
      if (!found.has(key)) found.set(key, { ...ref, files: new Set() })
      found.get(key).files.add(file)
    }
  }
  const versions = new Map()
  let failed = 0
  for (const ref of found.values()) {
    if (!versions.has(ref.name)) versions.set(ref.name, await published(ref.name))
    const list = versions.get(ref.name)
    const ok = list !== null && list.some(v => satisfies(v, ref.range))
    if (!ok) {
      failed++
      console.error(`npm-refs: ${ref.name}@${ref.range} — ${list === null ? 'пакета нет в npm' : 'нет подходящей опубликованной версии'} (${[...ref.files].join(', ')})`)
    }
  }
  console.log(`npm-refs: ${found.size} ссылок, ${failed} ошибок`)
  if (failed) process.exit(1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
