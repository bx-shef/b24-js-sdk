#!/usr/bin/env node
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkBlocks } from './_typecheck-blocks.mjs'
import { extractJsDocExamples } from './_extract-jsdoc-examples.mjs'
import { walkFiles } from './_docs-utils.mjs'
import { requireSdkTypes } from './_require-sdk-types.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
requireSdkTypes('jsdoc:typecheck-blocks')

// JSDOC_TYPECHECK_SRC — другой каталог исходников. Им пользуется только тест: он портит копию, а не
// packages/jssdk/src, иначе параллельный docs-lint видит исходник изменённым и выдаёт ложное предупреждение.
const SRC_DIR = process.env.JSDOC_TYPECHECK_SRC || join(REPO_ROOT, 'packages', 'jssdk', 'src')
if (process.env.JSDOC_TYPECHECK_SRC) {
  console.log(`jsdoc-typecheck: каталог исходников переопределён: ${SRC_DIR}`)
}

process.exit(checkBlocks({
  label: 'jsdoc-typecheck',
  repoRoot: REPO_ROOT,
  checkDir: join(REPO_ROOT, '.jsdoc-typecheck'),
  files: walkFiles(SRC_DIR, { extension: '.ts' }),
  extract: extractJsDocExamples
}))
