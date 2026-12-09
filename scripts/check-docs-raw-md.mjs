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
  { re: /<(?:pages-list|recipe-catalog)\b/, what: 'an unexpanded `<pages-list>` / `<recipe-catalog>` tag' },
  { re: /\S\s*```[\w-]*\s*$/, what: 'a code fence glued to the text before it' }
]

if (!existsSync(join(ROOT, 'raw'))) {
  console.error(`docs-raw-md: no built Markdown at ${join(ROOT, 'raw')}. Run \`pnpm run docs:generate\` first.`)
  process.exit(1)
}

const files = walkFiles(join(ROOT, 'raw'), { extension: '.md' })
const llmsFull = join(ROOT, 'llms-full.txt')
if (existsSync(llmsFull)) files.push(llmsFull)

const problems = []
for (const file of files) {
  let inCode = false
  readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
    if (inCode) {
      if (/^\s*(?:>\s*)*```\s*$/.test(line)) inCode = false
      return
    }
    for (const { re, what } of RULES) {
      if (re.test(line)) problems.push(`${relative(ROOT, file).split(sep).join('/')}:${index + 1}: ${what}`)
    }
    if (/^\s*(?:>\s*)*```/.test(line) || /\S\s*```[\w-]*\s*$/.test(line)) inCode = true
  })
}

if (problems.length > 0) {
  for (const problem of problems.slice(0, 50)) console.error(`docs-raw-md: ${problem}`)
  if (problems.length > 50) console.error(`docs-raw-md: … and ${problems.length - 50} more`)
  console.error(`docs-raw-md: ${problems.length} problem(s) in ${files.length} file(s)`)
  process.exit(1)
}
console.log(`docs-raw-md: 0 problem(s) in ${files.length} file(s)`)
