/**
 * MCP prompt `b24-jssdk-generate-example`: the REST API version is a closed list (#236).
 *
 * `defineMcpPrompt` is a Nuxt auto-import, so it is stubbed as identity: the
 * test checks the schema and the handler, not the MCP transport.
 */
import { describe, it, expect, beforeAll } from 'vitest'

let prompt: any

beforeAll(async () => {
  (globalThis as any).defineMcpPrompt = (definition: unknown) => definition
  // Путь вычисляется, а не пишется строкой: иначе проверка типов корня потянет файл сайта без авто-импортов Nuxt
  const file = new URL('../../../docs/server/mcp/prompts/b24-jssdk-generate-example.ts', import.meta.url).href
  prompt = (await import(/* @vite-ignore */ file)).default
})

describe('MCP-промпт b24-jssdk-generate-example: версия REST API (#236)', () => {
  it('принимает ver2, ver3, отсутствие значения и пустую строку', () => {
    for (const value of ['ver2', 'ver3', undefined, '']) {
      expect(prompt.inputSchema.restApiVersion.safeParse(value).success).toBe(true)
    }
  })

  it('отклоняет любую другую версию', () => {
    for (const value of ['v9', 'ver4', 'v3', '3', ' ']) {
      expect(prompt.inputSchema.restApiVersion.safeParse(value).success).toBe(false)
    }
  })

  it('без версии промпт просит ver2', async () => {
    const result = await prompt.handler({ usecase: 'обновить сделку' })
    expect(result.messages[0].content.text).toContain('REST API ver2')
  })
})

describe('MCP-промпт b24-jssdk-generate-example: клиент видит версию необязательной', () => {
  it('SDK MCP считает restApiVersion необязательным, usecase — обязательным', async () => {
    // SDK MCP — зависимость сайта документации, а не корня: ищем его оттуда
    const { createRequire } = await import('node:module')
    const fromDocs = createRequire(new URL('../../../docs/package.json', import.meta.url))
    const { isSchemaOptional } = await import(fromDocs.resolve('@modelcontextprotocol/sdk/server/zod-compat.js'))
    expect(isSchemaOptional(prompt.inputSchema.restApiVersion)).toBe(true)
    expect(isSchemaOptional(prompt.inputSchema.usecase)).toBe(false)
  })
})
