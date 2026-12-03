import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (path: string) => readFileSync(resolve(__dirname, '../../../docs/app', path), 'utf8')

// #181: левое меню сайтов семейства — B24ContentNavigation с видом прежнего меню (как bx-shef/b24-ui #189)
describe('левое меню документации', () => {
  it('сайдбар и мобильное меню — на B24ContentNavigation с общим видом', () => {
    expect(read('layouts/docs.vue')).toMatch(/<LazyB24ContentNavigation[\s\S]*hydrate-on-visible[\s\S]*:b24ui="contentNavigationB24ui"/)
    expect(read('components/header/HeaderBody.vue')).toMatch(/<B24ContentNavigation[\s\S]*:b24ui="contentNavigationB24ui"/)
  })

  it('вид прежнего меню: пункт 38px, 15px, активный по aria-current', () => {
    const source = read('composables/useNavigation.ts')
    expect(source).toContain('menu-item-vertical min-w-9.5 h-9.5')
    expect(source).toContain('text-(length:--ui-font-size-lg)')
    expect(source).toContain('aria-[current=page]:[--menu-item-background:var(--menu-item-background-active)]')
  })
})

describe('пункты левого меню (toContentNavigationLink, filterContentNavigation)', async () => {
  const { toContentNavigationLink, filterContentNavigation } = await import('../../../docs/app/utils/content-navigation')
  const group = toContentNavigationLink({
    title: 'Методы вызова',
    path: '/docs/actions/',
    icon: 'i-group',
    children: [
      { title: 'Call', path: '/docs/actions/call/', class: ['rest-api-ver3-only'] },
      { title: 'Batch', path: '/docs/actions/batch', badge: 'new' },
      { title: 'Вложенная', path: '/docs/actions/nested', badge: { label: 'beta', color: 'air-primary' }, children: [{ title: 'Deep', path: '/docs/actions/nested/deep' }] }
    ]
  } as never)

  it('страница: путь без слеша, exact, значок группы, класс версии на пункте (li)', () => {
    const call = group.children![0]!
    expect(call.path).toBe('/docs/actions/call')
    expect(call).toMatchObject({ exact: true, icon: 'i-group', b24ui: { item: 'rest-api-ver3-only' } })
    expect((call as { class?: unknown }).class).toBeUndefined()
  })

  it('бейдж: строка — заливкой, объект — как есть', () => {
    expect(group.children![1]!.badge).toEqual({ label: 'new', color: 'air-primary-alert' })
    expect(group.children![2]!.badge).toEqual({ label: 'beta', color: 'air-primary' })
  })

  it('фильтр находит страницу во вложенной группе и прячет пустые группы', () => {
    const found = filterContentNavigation([group], item => item.title === 'Deep')
    expect(found).toHaveLength(1)
    expect(found[0]!.children![0]!.children![0]!.title).toBe('Deep')
    expect(filterContentNavigation([group], () => false)).toEqual([])
  })
})
