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
    // Пути без слеша на конце, как у ссылок сайта: иначе href сервера и клиента расходятся
    expect(source).toMatch(/path: withoutTrailingSlash\(item\.path\)/)
    expect(source).toContain('exact: true')
  })
})
