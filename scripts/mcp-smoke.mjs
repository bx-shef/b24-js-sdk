#!/usr/bin/env node
// Сквозная проверка MCP сайта документации (#205): то, что ломалось незаметно для unit-тестов.
// node scripts/mcp-smoke.mjs [адрес сайта]   (по умолчанию http://localhost:3000)
import { readFileSync } from 'node:fs'

const base = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '')
const version = JSON.parse(readFileSync(new URL('../packages/jssdk/package.json', import.meta.url), 'utf8')).version
let id = 0
let failed = 0

async function rpc(method, params = {}) {
  const res = await fetch(`${base}/mcp/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'accept': 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params })
  })
  const text = await res.text()
  const json = text.startsWith('{') ? text : text.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5)).join('')
  return JSON.parse(json)
}
const call = async (name, args = {}) => (await rpc('tools/call', { name, arguments: args })).result
const textOf = result => result?.content?.[0]?.text ?? ''
const feedbackTool = 'b24-jssdk-submit-feedback'
const feedbackUri = 'b24jssdk://docs/feedback'
const hasFeedbackNotice = text => typeof text === 'string' && text.includes(feedbackTool)

function check(title, ok, detail = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${title}${ok || !detail ? '' : ` — ${detail}`}`)
  if (!ok) failed++
}

const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'mcp-smoke', version: '1' } })
check(`serverInfo.version = версия SDK ${version}`, init.result?.serverInfo?.version === version, JSON.stringify(init.result?.serverInfo))

// Поиск по-русски и по-английски находит нужное (контрольные запросы)
const golden = [['пакетный запрос', '/docs/actions/batch'], ['fetchList', '/docs/actions/fetch-list'], ['фильтр', '/docs/actions/filtering'], ['вебхук', '/docs/entry-points/hook']]
let firstPath = ''
for (const [query, expected] of golden) {
  const result = await call('b24-jssdk-search-documentation', { query, limit: 8 })
  const paths = (JSON.parse(textOf(result) || '{}').results ?? []).map(r => r.path)
  firstPath ||= paths[0] ?? ''
  check(`поиск «${query}» находит ${expected}`, paths.some(p => p.split('#')[0] === expected), paths.slice(0, 5).join(', '))
}

// Путь из поиска открывается инструментом страницы как есть, с якорем
const page = await call('b24-jssdk-get-documentation-page', { path: firstPath })
check(`страница по пути из поиска (${firstPath})`, !page?.isError && textOf(page).length > 200, textOf(page).slice(0, 200))
check('у страницы sourceUrl, product и version', !!page?.structuredContent?.sourceUrl && page?.structuredContent?.version === version, JSON.stringify(page?.structuredContent))

const bad = await call('b24-jssdk-get-documentation-page', { path: '/docs/../server' })
check('путь с .. отвергается', bad?.isError === true || !!(await rpc('tools/call', { name: 'b24-jssdk-get-documentation-page', arguments: { path: '/docs/../server' } })).error)

const list = await call('b24-jssdk-get-example', {})
const names = JSON.parse(textOf(list) || '{}').examples ?? []
check('get-example без имени отдаёт список примеров', names.length > 0, textOf(list).slice(0, 200))
if (names.length) {
  const one = await call('b24-jssdk-get-example', { exampleName: names[0] })
  check(`пример ${names[0]} отдаётся`, !one?.isError && textOf(one).length > 0)
}
const proto = await rpc('tools/call', { name: 'b24-jssdk-get-example', arguments: { exampleName: 'constructor' } })
check('имя constructor — понятный отказ, без сбоя', proto.result?.isError === true && /нет|не найден/i.test(textOf(proto.result)), JSON.stringify(proto).slice(0, 200))

const tools = (await rpc('tools/list')).result.tools
const feedbackStatus = await fetch(`${base}/api/feedback-status`)
const feedback = (await feedbackStatus.json()).enabled
check('инструмент отзывов доступен только при включённой доставке',
  feedbackStatus.ok && typeof feedback === 'boolean'
  && tools.some(item => item.name === 'b24-jssdk-submit-feedback') === feedback)
check('MCP предлагает отзыв только при включённой доставке', hasFeedbackNotice(init.result?.instructions) === feedback)
const feedbackCall = await rpc('tools/call', { name: feedbackTool, arguments: {} })
check('невалидный или отключённый вызов отзыва отклонён', !!feedbackCall.error || feedbackCall.result?.isError === true)
const feedbackGuide = await fetch(`${base}/raw/docs/getting-started/ai/mcp.md`)
check('справочник предлагает отзыв только при включённом сборе', feedbackGuide.ok && hasFeedbackNotice(await feedbackGuide.text()) === feedback)
const examplePrompt = await rpc('prompts/get', { name: 'b24-jssdk-generate-example', arguments: { usecase: 'прочитать список' } })
check('промпт предлагает отзыв только при включённом сборе', examplePrompt.result?.messages?.some(message => hasFeedbackNotice(message.content?.text)) === feedback)
const cases = {
  'list-documentation-pages': {},
  'list-getting-started-guides': {},
  'get-documentation-page': { path: '/docs/actions/call' },
  'get-example': {},
  'search-documentation': { query: 'fetchList' }
}
for (const [suffix, args] of Object.entries(cases)) {
  const name = 'b24-jssdk-' + suffix
  const tool = tools.find(item => item.name === name)
  const result = await call(name, args)
  check(name + ' публикует схему метаданных', tool?.outputSchema?.required?.includes('product') && tool.outputSchema.required.includes('version'))
  check(name + ' возвращает метаданные SDK', !result?.isError && result?.structuredContent?.version === version && result.structuredContent.product === '@bxshefby/b24jssdk')
  check(name + ' сохраняет основной ответ и управляет подсказкой', result?.content?.slice(1).some(item => hasFeedbackNotice(item.text)) === feedback)
}
const search = await call('b24-jssdk-search-documentation', { query: 'fetchList' })
check('структура поиска совпадает с JSON в тексте', JSON.stringify(search.structuredContent) === JSON.stringify(JSON.parse(textOf(search))))
const resources = (await rpc('resources/list')).result.resources
check('ресурс обратной связи доступен только при включённом сборе', resources.some(resource => resource.uri === feedbackUri) === feedback)
const feedbackResource = await rpc('resources/read', { uri: feedbackUri })
check('ресурс обратной связи следует настройке', feedback
  ? hasFeedbackNotice(feedbackResource.result?.contents[0]?.text)
  : !!feedbackResource.error)
const prefix = new URL(base).pathname.replace(/\/$/, '')
const pageCatalog = JSON.parse(textOf(await call('b24-jssdk-list-documentation-pages')) || '[]')
const pagePaths = pageCatalog.map(page => page.path.startsWith(`${prefix}/`) ? page.path.slice(prefix.length) : page.path).sort()
const resourcePaths = resources.filter(resource => resource.uri.startsWith('b24jssdk://pages/')).map(resource => new URL(resource.uri).pathname).sort()
check('каталоги ресурсов и страниц совпадают', pagePaths.length > 0 && JSON.stringify(resourcePaths) === JSON.stringify(pagePaths), `${resourcePaths.length} ресурсов, ${pagePaths.length} страниц`)
const servicePath = '/docs/actions/.navigation'
check('служебный файл исключён из каталогов', !pagePaths.includes(servicePath) && !resourcePaths.includes(servicePath))
const serviceResource = await rpc('resources/read', { uri: `b24jssdk://pages${servicePath}` })
check('служебный URI не читается', !!serviceResource.error && !serviceResource.result)

for (const [uri, path] of [['b24jssdk://docs/llms.txt', '/llms.txt'], ['b24jssdk://pages/docs/actions/call', '/raw/docs/actions/call.md']]) {
  if (path === '/llms.txt' && (await fetch(base + path)).status === 404) {
    check('отсутствующий llms.txt исключён из каталога', !resources.some(resource => resource.uri === uri))
    continue
  }
  check(uri + ' в каталоге', resources.some(resource => resource.uri === uri))
  const read = await rpc('resources/read', { uri })
  const response = await fetch(base + path)
  check(uri + ' совпадает с HTTP', response.ok && read.result?.contents[0].text === await response.text())
}

if (failed) {
  console.error(`MCP: провалов — ${failed}`)
  process.exit(1)
}
console.log('MCP: все проверки пройдены')
