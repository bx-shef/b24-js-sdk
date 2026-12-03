/**
 * Сквозной пример «b24ui + SDK + иконки» — страница playgrounds/nuxt /deal-board.
 * Проверяем чистую логику и то, что каждая иконка страницы есть в наборе bx24:
 * неизвестное имя @nuxt/icon не роняет, а молча рисует пустое место.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  DEAL_STATE_VIEW,
  DEAL_ENTITY_TYPE_ID,
  dealAmount,
  dealListParams,
  dealPath,
  dealState,
  formatAmount,
  summarizeDeals
} from '../../../playgrounds/nuxt/app/utils/deal-board'
import { EnumCrmEntityTypeId } from '../../../packages/jssdk/src'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const pageSource = readFileSync(resolve(root, 'playgrounds/nuxt/app/pages/deal-board.vue'), 'utf8')

function bx24IconNames(): Set<string> {
  // Набор иконок приходит вместе с b24ui — берём ту же копию, что видит песочница.
  const fromUi = createRequire(resolve(root, 'playgrounds/nuxt/node_modules/@bxshefby/b24ui-nuxt/package.json'))
  const json = fromUi('@bxshefby/icons-json/icons.json') as { prefix: string, icons: Record<string, unknown> }
  expect(json.prefix).toBe('bx24')
  return new Set(Object.keys(json.icons))
}

describe('deal-board: чистая логика', () => {
  it('тип сущности — сделка SDK, запрос — последние сверху', () => {
    expect(DEAL_ENTITY_TYPE_ID).toBe(EnumCrmEntityTypeId.deal)
    expect(dealListParams()).toEqual({
      entityTypeId: 2,
      order: { id: 'DESC' },
      select: ['id', 'title', 'opportunity', 'currencyId', 'stageSemanticId']
    })
  })

  it('состояние по stageSemanticId; неизвестное — в работе', () => {
    expect(dealState('S')).toBe('won')
    expect(dealState('F')).toBe('lost')
    expect(dealState('P')).toBe('progress')
    expect(dealState(null)).toBe('progress')
    expect(dealState('X')).toBe('progress')
  })

  it('сумма: строка, число, мусор', () => {
    expect(dealAmount('1840.50')).toBe(1840.5)
    expect(dealAmount(15)).toBe(15)
    expect(dealAmount(null)).toBe(0)
    expect(dealAmount('abc')).toBe(0)
  })

  it('сводка не складывает разные валюты', () => {
    const s = summarizeDeals([
      { id: 1, title: 'a', opportunity: '100', currencyId: 'BYN', stageSemanticId: 'P' },
      { id: 2, title: 'b', opportunity: 50, currencyId: 'BYN', stageSemanticId: 'S' },
      { id: 3, title: 'c', opportunity: '10', currencyId: 'USD', stageSemanticId: 'F' },
      { id: 4, title: null, opportunity: null, currencyId: null, stageSemanticId: null }
    ])
    expect(s.count).toEqual({ progress: 2, won: 1, lost: 1 })
    expect({ ...s.amountByCurrency }).toEqual({ 'BYN': 150, 'USD': 10, '—': 0 })
  })

  it('валюта «constructor» не ломает сводку', () => {
    const s = summarizeDeals([{ id: 1, title: 'a', opportunity: 1, currencyId: 'constructor', stageSemanticId: 'P' }])
    expect(s.amountByCurrency.constructor).toBe(1)
  })

  it('сумма для людей — с кодом валюты', () => {
    expect(formatAmount(1840.5, 'BYN')).toBe('1 840,50 BYN')
    expect(formatAmount(0, '—')).toBe('0,00')
  })

  it('путь сделки только для положительного целого id', () => {
    expect(dealPath(42)).toBe('/crm/deal/details/42/')
    expect(() => dealPath(0)).toThrow(TypeError)
    expect(() => dealPath(1.5)).toThrow(TypeError)
    expect(() => dealPath(Number.NaN)).toThrow(TypeError)
  })
})

describe('deal-board: иконки', () => {
  const names = bx24IconNames()
  const used = new Set<string>([
    ...Object.values(DEAL_STATE_VIEW).map(v => v.icon),
    ...pageSource.match(/i-bx24-[a-z0-9-]+/g) ?? []
  ])

  it('страница вообще использует иконки bx24', () => {
    expect(used.size).toBeGreaterThan(3)
  })

  for (const icon of used) {
    it(`${icon} есть в наборе bx24`, () => {
      expect(names.has(icon.replace(/^i-bx24-/, ''))).toBe(true)
    })
  }
})
