/**
 * Ранжированный поиск по документации для MCP (#134, A3).
 *
 * Portal-free (`jsSdk:unit`).
 */
import { describe, it, expect } from 'vitest'
import { rankSections } from '../../../docs/server/utils/searchDocs'
import type { DocSection } from '../../../docs/server/utils/searchDocs'

const sections: DocSection[] = [
  { id: '/docs/actions/call-list', title: 'CallList', titles: [], content: 'Метод callList загружает все записи списка постранично. Пример: b24.actions.v2.callList.make({ method: \'crm.item.list\' })' },
  { id: '/docs/actions/call-list#ограничения', title: 'Ограничения', titles: ['CallList'], content: 'Не больше 50 записей за запрос; фильтрация по полю ID обязательна для больших списков.' },
  { id: '/docs/actions/batch', title: 'Batch', titles: [], content: 'Пакетный запрос: до 50 команд за один вызов. Используйте batch, когда команд много.', restApiVersion: null },
  { id: '/docs/actions/filtering', title: 'Фильтрация', titles: [], content: 'Фильтры списков: операторы >=, <=, массивы значений.' },
  { id: '/docs/examples/disk-upload', title: 'Загрузить файл на Диск', titles: [], content: 'Рецепт: файл загружается методом disk.folder.uploadfile через B24Hook.' },
  { id: '/docs/getting-started/migration/v3#calllist', title: 'callList: замена', titles: ['Миграция на 3.0'], content: 'callList заменён на callList.make: callList, callList, callList.' },
  { id: '/docs/actions/call', title: 'Call', titles: [], content: 'Один вызов REST API v3: b24.actions.v3.call.make.', restApiVersion: 'rest-api-ver3' }
]

describe('rankSections', () => {
  it('точное имя метода находит раздел с ним первым', () => {
    const hits = rankSections(sections, 'callList')
    expect(hits[0]!.path).toBe('/docs/actions/call-list')
  })

  it('основная страница выше руководства по миграции', () => {
    const paths = rankSections(sections, 'callList').map(hit => hit.path)
    expect(paths.indexOf('/docs/actions/call-list')).toBeLessThan(paths.indexOf('/docs/getting-started/migration/v3#calllist'))
  })

  it('имя REST-метода с точками', () => {
    expect(rankSections(sections, 'crm.item.list')[0]!.path).toBe('/docs/actions/call-list')
    expect(rankSections(sections, 'disk.folder.uploadfile')[0]!.path).toBe('/docs/examples/disk-upload')
  })

  it('русская задача — по началу слов («загрузить файл на диск», «фильтрация»)', () => {
    expect(rankSections(sections, 'загрузить файл на диск')[0]!.path).toBe('/docs/examples/disk-upload')
    expect(rankSections(sections, 'фильтрация списков')[0]!.path).toBe('/docs/actions/filtering')
  })

  it('совпадение в заголовке важнее совпадения в тексте', () => {
    expect(rankSections(sections, 'пакетный batch')[0]!.path).toBe('/docs/actions/batch')
  })

  it('фрагмент — вокруг найденного, с путём заголовков', () => {
    const hit = rankSections(sections, 'обязательна')[0]!
    expect(hit.title).toBe('CallList › Ограничения')
    expect(hit.snippet).toContain('обязательна')
    expect(hit.snippet.length).toBeLessThanOrEqual(242)
  })

  it('версия REST страницы передаётся, если задана', () => {
    expect(rankSections(sections, 'Call v3').find(hit => hit.path === '/docs/actions/call')!.restApiVersion).toBe('rest-api-ver3')
  })

  it('синонимы: «батч» находит batch, «выгрузить список» — callList', () => {
    expect(rankSections(sections, 'батч')[0]!.path).toBe('/docs/actions/batch')
    expect(rankSections(sections, 'выгрузить список')[0]!.path).toBe('/docs/actions/call-list')
  })

  it('слова сверх 12 не учитываются', () => {
    const query = Array.from({ length: 12 }, (_, i) => `слово${i}`).join(' ') + ' batch'
    expect(rankSections(sections, query)).toEqual([])
  })

  it('пустой или бессмысленный запрос — пусто; лимит соблюдается', () => {
    expect(rankSections(sections, '  ')).toEqual([])
    expect(rankSections(sections, 'zzzqqq')).toEqual([])
    expect(rankSections(sections, 'запрос', 1)).toHaveLength(1)
    expect(rankSections(sections, 'запрос', 999).length).toBeLessThanOrEqual(20)
  })
})
