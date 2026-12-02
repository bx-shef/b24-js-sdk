import { describe, expect, it } from 'vitest'
import { docPagePath } from '../../../docs/server/utils/knowledgeContract'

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
