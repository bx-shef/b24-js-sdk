/**
 * Размер бандла «вебхук + вызов» по настоящей сборке (#128).
 *
 * Ядро SDK не тянет luxon (#123): это держат сторож импортов (`fork-guards.test.mjs`) и юнит-тесты формата.
 * Сторож смотрит на импорты, а не на результат: luxon может вернуться через новый транзитивный путь, который
 * правило не описывает. Здесь — сборка esbuild из `dist` (то, что получает потребитель из npm), metafile и
 * потолок размера.
 *
 * `dist` собирает `pnpm run package-jssdk:prepare`; в CI он есть (job `prepare`). Локально без `dist` тест
 * пропускается, в CI — падает.
 *
 * Portal-free (`jsSdk:unit`).
 */
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { describe, it, expect } from 'vitest'
import { build } from 'esbuild'

const DIST = fileURLToPath(new URL('../../../packages/jssdk/dist/esm/index.mjs', import.meta.url))
const hasDist = existsSync(DIST)

// Замер 28.11 (#123): 54,5 КБ gzip. Запас ~10 %, чтобы обычная правка не красила тест, а возврат luxon (~22 КБ) — красил
const S1_GZIP_CEILING = 60 * 1024

// Сценарий S1: вебхук и один вызов — минимальное использование SDK
const S1 = `
import { B24Hook } from ${JSON.stringify(DIST)}
const b24 = B24Hook.fromWebhookUrl('https://example.bitrix24.by/rest/1/abc/')
b24.actions.v2.call.make({ method: 'user.current', requestId: 'x' }).then(r => console.log(r))
`

async function bundleS1() {
  const result = await build({
    stdin: { contents: S1, resolveDir: process.cwd(), loader: 'js' },
    bundle: true,
    minify: true,
    format: 'esm',
    platform: 'browser',
    write: false,
    metafile: true,
    logLevel: 'silent'
  })
  const output = result.outputFiles[0]!
  // metafile.inputs перечисляет и модули, которые tree-shaking выкинул целиком; в выход попало только то, у чего
  // bytesInOutput > 0
  const [meta] = Object.values(result.metafile.outputs)
  const inputs = Object.entries(meta!.inputs).filter(([, input]) => input.bytesInOutput > 0).map(([path]) => path)
  return { gzip: gzipSync(output.contents, { level: 9 }).length, inputs }
}

describe.skipIf(!hasDist && !process.env.CI)('бандл «вебхук + вызов» из dist', () => {
  it('dist собран', () => {
    expect(hasDist, 'нет packages/jssdk/dist — запустите pnpm run package-jssdk:prepare').toBe(true)
  })

  it('luxon в бандл не попадает', async () => {
    const { inputs } = await bundleS1()
    expect(inputs.filter(path => path.includes('/luxon/'))).toEqual([])
  })

  it(`gzip не больше ${S1_GZIP_CEILING / 1024} КБ`, async () => {
    const { gzip } = await bundleS1()
    console.info(`S1 gzip: ${(gzip / 1024).toFixed(1)} КБ`)
    expect(gzip).toBeLessThanOrEqual(S1_GZIP_CEILING)
  })
}, 60_000)
