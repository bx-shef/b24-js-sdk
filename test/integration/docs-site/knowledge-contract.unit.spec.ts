import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { KNOWLEDGE_PRODUCT, knowledgeMeta, restVersionOf } from '../../../docs/server/utils/knowledgeContract'

const schema = JSON.parse(readFileSync(resolve(__dirname, '../../../docs/public/ai/knowledge-contract.v1.json'), 'utf8'))

describe('контракт знаний семейства (#146)', () => {
  it('схема: обязательны product и version, поля — общие для UI, SDK и Icons', () => {
    expect(schema.required).toEqual(['product', 'version'])
    expect(Object.keys(schema.$defs.meta.properties).sort())
      .toEqual(['framework', 'iconVersion', 'product', 'restVersion', 'sourceUrl', 'version'])
    expect(schema.$defs.meta.properties.restVersion.enum).toEqual(['v2', 'v3'])
  })

  it('метка раздела переводится в v2 / v3, иное — без поля', () => {
    expect(restVersionOf('rest-api-ver2')).toBe('v2')
    expect(restVersionOf('rest-api-ver3')).toBe('v3')
    expect(restVersionOf(null)).toBeUndefined()
    expect(restVersionOf('v3')).toBeUndefined()
  })

  it('мета: продукт и версия; пустой адрес не попадает в ответ', () => {
    expect(knowledgeMeta('3.1.0')).toEqual({ product: KNOWLEDGE_PRODUCT, version: '3.1.0' })
    expect(knowledgeMeta('3.1.0', 'https://x/docs/a/')).toEqual({ product: KNOWLEDGE_PRODUCT, version: '3.1.0', sourceUrl: 'https://x/docs/a/' })
    expect(knowledgeMeta('3.1.0', '')).not.toHaveProperty('sourceUrl')
  })
})
