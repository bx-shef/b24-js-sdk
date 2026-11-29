/**
 * Заявка на разработку из чата (#44): инструмент `request_development` и карточка, как у b24-ui.
 * Адрес формы — константа окна; модель и ответ сервера его не задают. Portal-free (`jsSdk:unit`).
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DEV_REQUEST_GOALS, DEV_REQUEST_TYPE, DEV_REQUEST_URL, devRequestFromPart } from '../../../docs/shared/devRequest'
import { devRequestInputSchema, devRequestResult } from '../../../docs/server/utils/devRequestTool'

const read = (path: string) => readFileSync(resolve(__dirname, '../../..', path), 'utf8')

describe('заявка на разработку', () => {
  it('тип и цели — общие с b24-ui', () => {
    expect(DEV_REQUEST_TYPE).toBe('dev')
    expect(DEV_REQUEST_GOALS).toEqual({ suggested: 'Dev Request Suggested', opened: 'Dev Request Form Opened', submitted: 'Dev Request Form Submitted' })
    expect(DEV_REQUEST_URL).toBe('/request/?source=chat')
  })

  it('результат инструмента без адреса, даже если модель его прислала', () => {
    const input = devRequestInputSchema.parse({ summary: ' Нужна интеграция с 1С ', kind: 'feature' })
    const result = devRequestResult({ ...input, url: 'https://evil.example' } as any)
    expect(result).toEqual({ summary: 'Нужна интеграция с 1С', kind: 'feature' })
  })

  it('схема ввода: вид из списка, текст не пустой и не длиннее 1500', () => {
    expect(devRequestInputSchema.safeParse({ summary: 'x', kind: 'spam' }).success).toBe(false)
    expect(devRequestInputSchema.safeParse({ summary: '  ', kind: 'bug' }).success).toBe(false)
    expect(devRequestInputSchema.safeParse({ summary: 'a'.repeat(1501), kind: 'bug' }).success).toBe(false)
  })

  it('карточка — только из готового результата нужного инструмента', () => {
    const output = { summary: 'Ошибка в callList', kind: 'bug', url: 'https://evil.example' }
    expect(devRequestFromPart('request_development', { state: 'output-available', output })).toEqual({ summary: 'Ошибка в callList', kind: 'bug' })
    expect(devRequestFromPart('request_development', { state: 'input-available', output })).toBeNull()
    expect(devRequestFromPart('b24-jssdk-search-documentation', { state: 'output-available', output })).toBeNull()
    expect(devRequestFromPart('request_development', { state: 'output-available', output: { summary: ' ' } })).toBeNull()
    expect(devRequestFromPart('request_development', { state: 'output-available', output: { summary: 'x', kind: '<b>' } })).toEqual({ summary: 'x', kind: 'question' })
  })

  it('в промптах обоих чатов нет ссылки на форму, есть инструмент', () => {
    for (const file of ['docs/server/api/ai.post.ts', 'docs/modules/bx-assistant/runtime/server/api/search.ts']) {
      const source = read(file)
      expect(source).not.toMatch(/request\?source=chat/)
      expect(source).toMatch(/request_development: requestDevelopmentTool/)
    }
  })

  it('форма: тип dev в странице и в белом списке обёртки', () => {
    expect(read('docs/public/b24-form.html')).toMatch(/var TYPES = \['dev'\]/)
    expect(read('docs/app/pages/request.vue')).toMatch(/DEV_REQUEST_TYPE/)
  })
})
