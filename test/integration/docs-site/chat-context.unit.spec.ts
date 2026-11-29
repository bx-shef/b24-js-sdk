/**
 * Контекст чата помощника (#134, A1): фреймворк и версия REST API — разные поля.
 *
 * Раньше клиент слал версию REST в `restApiVersion`, а сервер читал её как фреймворк и всегда отвечал «под Nuxt».
 *
 * Portal-free (`jsSdk:unit`).
 */
import { describe, it, expect } from 'vitest'
import { parseChatContext, contextPrompt } from '../../../docs/server/utils/chatContext'

describe('parseChatContext', () => {
  it('версия REST из нового поля restVersion', () => {
    expect(parseChatContext({ restVersion: 'v3' }).restVersion).toBe('v3')
    expect(parseChatContext({ restVersion: 'v2' }).restVersion).toBe('v2')
  })

  it('старое поле restApiVersion от прежней версии страницы понимается как версия REST, не как фреймворк', () => {
    const context = parseChatContext({ restApiVersion: 'rest-api-ver3' })
    expect(context.restVersion).toBe('v3')
    expect(context.framework).toBeUndefined()
    expect(parseChatContext({ restApiVersion: 'rest-api-ver2' }).restVersion).toBe('v2')
  })

  it('мусор и пустое тело — v2 без фреймворка', () => {
    for (const body of [undefined, null, {}, { restVersion: 'v4', framework: 'react' }, { restApiVersion: 'vue' }]) {
      expect(parseChatContext(body as any)).toEqual({ framework: undefined, restVersion: 'v2', page: undefined })
    }
  })

  it('фреймворк только из списка', () => {
    expect(parseChatContext({ framework: 'node' }).framework).toBe('node')
    expect(parseChatContext({ framework: 'vue' }).framework).toBe('vue')
    expect(parseChatContext({ framework: 'nuxt' }).framework).toBe('nuxt')
  })

  it('путь страницы очищается и ограничен', () => {
    expect(parseChatContext({ currentPage: '/docs/actions/call`)\n<x>' }).page).toBe('/docs/actions/callx')
    expect(parseChatContext({ currentPage: '/' + 'a'.repeat(500) }).page).toHaveLength(300)
    expect(parseChatContext({ currentPage: 42 }).page).toBeUndefined()
  })
})

describe('contextPrompt', () => {
  it('называет выбранную версию REST и не путает её с версией SDK', () => {
    expect(contextPrompt({ restVersion: 'v3' })).toContain('REST API v3')
    expect(contextPrompt({ restVersion: 'v3' })).toContain('b24.actions.v3')
    expect(contextPrompt({ restVersion: 'v2' })).toContain('b24.actions.v2')
    expect(contextPrompt({ restVersion: 'v2' })).toContain('SDK version')
  })

  it('без фреймворка не выдумывает Nuxt, а выбирает по точке входа или спрашивает', () => {
    const text = contextPrompt({ restVersion: 'v2' })
    expect(text).not.toMatch(/framework is \*\*(Nuxt|Vue)/)
    expect(text).toContain('B24Frame')
    expect(text).toContain('ask')
  })

  it('node — серверные точки входа', () => {
    expect(contextPrompt({ restVersion: 'v2', framework: 'node' })).toContain('B24Hook')
  })

  it('страница — в промпте', () => {
    expect(contextPrompt({ restVersion: 'v2', page: '/docs/actions/call' })).toContain('`/docs/actions/call`')
  })
})
