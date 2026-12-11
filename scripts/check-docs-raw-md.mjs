#!/usr/bin/env node

/**
 * Asserts the Markdown versions of the documentation (`/raw/…md`, `llms-full.txt`)
 * carry no render-only leftovers (#238).
 *
 * Agents read these instead of the HTML pages. Before #238 they got
 * `{className="language-ts-type shiki …"}` and `{rel="[\"nofollow\"]"}` in the
 * middle of sentences (758 lines on 84 of 99 pages), empty `<pages-list>`
 * tags instead of the list of a section's pages, and a code fence glued to a
 * list item, which swallowed the next heading into the code block. None of
 * that breaks the build, so it ships silently — this runs in the `docs-build`
 * job after `docs:generate`.
 *
 * Checked outside fenced code blocks only: a code sample may legitimately
 * contain `className=`.
 */

import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname, relative, sep, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { walkFiles } from './_docs-utils.mjs'

const ROOT = process.env.DOCS_RAW_ROOT
  ? resolve(process.env.DOCS_RAW_ROOT)
  : resolve(dirname(fileURLToPath(import.meta.url)), '..', 'docs', '.output', 'public')

const RULES = [
  { re: /\{[^}\n]*className=/, what: 'render attributes `{className=…}` left in the text' },
  { re: /\{rel=/, what: 'link attributes `{rel=…}` left in the text' },
  { re: /<[a-z][\w-]*\s[^>]*\b(?:className|dataFootnotes)=/i, what: 'render attributes on an HTML element (`<section className=…>`)' },
  { re: /<(?:pages-list|recipe-catalog)\b|^\s*(?:>\s*)?:{1,2}(?:pages-list|recipe-catalog)(?=\s|\{|$)/, what: 'an empty or unexpanded documentation list (`pages-list` / `recipe-catalog`)' },
  { test: line => gluedFence(line) !== null, what: 'a code fence glued to the text before it' }
]

// Same predicate as `gluedFence` in docs/server/utils/clearMD.ts: a fence after
// quote/list prefixes only (`> ```ts`, `- ```ts`) is valid Markdown. The unit
// tests feed both the same lines (clear-md.unit.spec.ts, check-docs-raw-md.test.mjs).
const FENCE_PREFIX = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s*)?$/
function gluedFence(line) {
  const glued = /^(.*\S)\s*```[\w-]*\s*$/.exec(line)
  if (!glued) return null
  const before = glued[1]
  if (FENCE_PREFIX.test(before)) return null
  if (/`/.test(before.replace(/`[^`]*`/g, ''))) return null
  return before
}
const OPENER = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)?```[^`]*$/
const QUOTED = /^\s*>/

if (!existsSync(join(ROOT, 'raw'))) {
  console.error(`docs-raw-md: no built Markdown at ${join(ROOT, 'raw')}. Run \`pnpm run docs:generate\` first.`)
  process.exit(1)
}

const files = walkFiles(join(ROOT, 'raw'), { extension: '.md' })
for (const name of ['llms-full.txt', 'llms.txt']) {
  if (existsSync(join(ROOT, name))) files.push(join(ROOT, name))
}

const problems = []
for (const file of files) {
  let inCode = false
  let quotedOpener = false
  const where = index => `${relative(ROOT, file).split(sep).join('/')}:${index + 1}`
  readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
    if (inCode) {
      if (/^\s*(?:>\s*)*```\s*$/.test(line)) {
        // Closed by a quoted fence but opened outside the quote: the opening fence fell out of its quote.
        // (Code lines themselves may start with `>`, e.g. the end of a TypeScript generic, so only the fence counts.)
        if (!quotedOpener && QUOTED.test(line)) problems.push(`${where(index)}: a code block opened outside a quote but closed inside it`)
        inCode = false
      }
      return
    }
    for (const { re, test, what } of RULES) {
      if (re ? re.test(line) : test(line)) problems.push(`${where(index)}: ${what}`)
    }
    if (OPENER.test(line) || gluedFence(line) !== null) {
      inCode = true
      quotedOpener = QUOTED.test(line)
    }
  })
}

if (problems.length > 0) {
  for (const problem of problems.slice(0, 50)) console.error(`docs-raw-md: ${problem}`)
  if (problems.length > 50) console.error(`docs-raw-md: … and ${problems.length - 50} more`)
  console.error(`docs-raw-md: ${problems.length} problem(s) in ${files.length} file(s)`)
  process.exit(1)
}
console.log(`docs-raw-md: 0 problem(s) in ${files.length} file(s)`)
