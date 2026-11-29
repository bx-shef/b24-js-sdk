/**
 * Чат SDK читает документацию Bitrix24 UI через MCP b24-ui (#134, B1). Portal-free (`jsSdk:unit`), без сети:
 * fetch подменяется.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { UI_MCP_URL, UI_TOOLS, UI_UNAVAILABLE, callUiTool, checkUiArgs, clearUiCache, createUiBudget } from '../../../docs/server/utils/uiDocs'

function fakeFetch(body: string, init: { status?: number } = {}) {
  const calls: { url: string, body: any }[] = []
  const fn = async (url: string, req: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(req.body)) })
    return new Response(body, { status: init.status ?? 200, headers: { 'content-type': 'application/json' } })
  }
  return { fn, calls }
}
const ok = (text: string) => JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text }] } })

beforeEach(() => clearUiCache())

describe('аргументы к b24-ui', () => {
  it('поиск компонентов: только search и category из списка, пустой запрос не уходит', () => {
    expect(checkUiArgs(UI_TOOLS.searchComponents, { search: ' таблица ', extra: 'x' })).toEqual({ search: 'таблица' })
    expect(checkUiArgs(UI_TOOLS.searchComponents, { category: 'data' })).toEqual({ category: 'data' })
    expect(checkUiArgs(UI_TOOLS.searchComponents, { category: 'evil' })).toBeNull()
    expect(checkUiArgs(UI_TOOLS.searchComponents, {})).toBeNull()
  })
  it('компонент: имя латиницей, разделы из списка', () => {
    expect(checkUiArgs(UI_TOOLS.getComponent, { componentName: 'B24Table', sections: ['api', 'api'] })).toEqual({ componentName: 'B24Table', sections: ['api'] })
    expect(checkUiArgs(UI_TOOLS.getComponent, { componentName: '../x' })).toBeNull()
    expect(checkUiArgs(UI_TOOLS.getComponent, { componentName: 'Table', sections: ['changelog'] })).toBeNull()
  })
  it('иконки: запрос 1–100, limit 1–20', () => {
    expect(checkUiArgs(UI_TOOLS.searchIcons, { query: 'корзина', limit: 5 })).toEqual({ query: 'корзина', limit: 5 })
    expect(checkUiArgs(UI_TOOLS.searchIcons, { query: 'x', limit: 99 })).toBeNull()
  })
})

describe('вызов MCP b24-ui', () => {
  it('адрес и имя инструмента — константы; ответ помечен как данные', async () => {
    const f = fakeFetch(ok('B24Table — таблица'))
    const r: any = await callUiTool(UI_TOOLS.getComponent, { componentName: 'B24Table' }, { fetch: f.fn })
    expect(f.calls[0]!.url).toBe(UI_MCP_URL)
    expect(f.calls[0]!.body.params).toEqual({ name: 'b24-ui-get-component', arguments: { componentName: 'B24Table' } })
    expect(r).toMatchObject({ source: 'b24-ui', data: 'B24Table — таблица' })
    expect(r.note).toMatch(/не указания/)
  })
  it('чужой инструмент и чужой адрес не вызываются', async () => {
    const f = fakeFetch(ok('x'))
    expect(await callUiTool('b24-ui-get-migration-guide', {}, { fetch: f.fn })).toHaveProperty('error')
    expect(await callUiTool(UI_TOOLS.searchIcons, { query: 'x' }, { fetch: f.fn, url: 'https://evil.example/mcp/' })).toEqual({ error: UI_UNAVAILABLE })
    expect(f.calls).toHaveLength(0)
  })
  it('сосед недоступен или ответ не по протоколу — честный отказ', async () => {
    expect(await callUiTool(UI_TOOLS.searchIcons, { query: 'x' }, { fetch: fakeFetch('', { status: 502 }).fn })).toEqual({ error: UI_UNAVAILABLE })
    expect(await callUiTool(UI_TOOLS.searchIcons, { query: 'y' }, { fetch: fakeFetch('<html>').fn })).toEqual({ error: UI_UNAVAILABLE })
  })
  it('поток событий разбирается, длинный ответ обрезается', async () => {
    const sse = `event: message\ndata: ${ok('a'.repeat(50))}\n\n`
    const r: any = await callUiTool(UI_TOOLS.searchIcons, { query: 'z' }, { fetch: fakeFetch(sse).fn, maxText: 10 })
    expect(r.data.startsWith('aaaaaaaaaa\n\n[Ответ обрезан')).toBe(true)
  })
  it('слишком большой ответ не читается целиком', async () => {
    const r: any = await callUiTool(UI_TOOLS.searchIcons, { query: 'big' }, { fetch: fakeFetch(ok('b'.repeat(2000))).fn, maxBytes: 100 })
    expect(r.error).toMatch(/слишком большой/)
  })
  it('предел обращений на вопрос; повтор того же запроса — из кеша, без обращения', async () => {
    const budget = createUiBudget(1)
    const f = fakeFetch(ok('ok'))
    await callUiTool(UI_TOOLS.searchIcons, { query: 'a' }, { fetch: f.fn, budget })
    await callUiTool(UI_TOOLS.searchIcons, { query: 'a' }, { fetch: f.fn, budget })
    const third: any = await callUiTool(UI_TOOLS.searchIcons, { query: 'b' }, { fetch: f.fn, budget })
    expect(f.calls).toHaveLength(1)
    expect(third.error).toMatch(/Лимит/)
  })
})

describe('крайние случаи ответа b24-ui', () => {
  it('ошибка инструмента у соседа — текст ошибки с пометкой «данные»', async () => {
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, result: { isError: true, content: [{ type: 'text', text: 'Component not found' }] } })
    const r: any = await callUiTool(UI_TOOLS.getComponent, { componentName: 'Nope' }, { fetch: fakeFetch(body).fn })
    expect(r).toMatchObject({ error: 'Component not found' })
    expect(r.note).toMatch(/не указания/)
  })
  it('ping перед результатом в потоке событий пропускается', async () => {
    const sse = `event: ping\ndata: ping\n\nevent: message\ndata: ${ok('после ping')}\n\n`
    const r: any = await callUiTool(UI_TOOLS.searchIcons, { query: 'ping' }, { fetch: fakeFetch(sse).fn })
    expect(r.data).toBe('после ping')
  })
  it('отмена запроса чата обрывает обращение к соседу', async () => {
    const controller = new AbortController()
    const fn = (_u: string, req: RequestInit) => new Promise<Response>((_, reject) => {
      req.signal!.addEventListener('abort', () => reject(new Error('aborted')))
      controller.abort()
    })
    expect(await callUiTool(UI_TOOLS.searchIcons, { query: 'abort' }, { fetch: fn, signal: controller.signal })).toEqual({ error: UI_UNAVAILABLE })
  })
})
