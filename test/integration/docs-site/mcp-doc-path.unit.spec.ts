import { describe, expect, it } from 'vitest'
import { docPagePath, withMeta } from '../../../docs/server/utils/knowledgeContract'

// #205: путь из результата поиска должен открываться инструментом страницы как есть.
describe('MCP: путь страницы документации', () => {
  it('принимает путь с якорем и слешем на конце', () => {
    expect(docPagePath('/docs/actions/filtering#фильтр-по-дате', '')).toBe('/docs/actions/filtering')
    expect(docPagePath('/docs/actions/call/', '')).toBe('/docs/actions/call')
  })

  it('срезает базовый адрес сайта, который поиск добавляет к пути', () => {
    expect(docPagePath('/b24-js-sdk/docs/actions/call#a', '/b24-js-sdk')).toBe('/docs/actions/call')
  })

  it('отвергает всё, что не путь внутри /docs/', () => {
    for (const bad of ['/docs/../server', '/api/mcp', '/docs/x?y=1', '/docs/x%2e', 'https://evil.test/docs/x', '/docs//x', '/docs/', '']) {
      expect(docPagePath(bad, '')).toBeNull()
    }
  })
})

describe('MCP: ответ-список с метаданными', () => {
  it('текст — JSON списка, structuredContent — product и version', () => {
    const result = withMeta('3.3.0', { examples: ['a'] })
    expect(JSON.parse(result.content[0]!.text)).toEqual({ examples: ['a'] })
    expect(result.structuredContent).toEqual({ product: '@bxshefby/b24jssdk', version: '3.3.0' })
  })
})
