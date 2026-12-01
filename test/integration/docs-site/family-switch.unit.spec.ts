/**
 * Переключатель продуктов UI / JS SDK / Icons (#134, B2): тот же список, что у b24-ui (bx-shef/b24-ui#138).
 * Portal-free (`jsSdk:unit`).
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { CURRENT_PRODUCT, FAMILY_PRODUCTS } from '../../../docs/shared/family'

const read = (file: string) => readFileSync(resolve(__dirname, '../../..', file), 'utf8')

describe('переключатель UI / JS SDK / Icons', () => {
  it('три продукта в порядке b24-ui, свой сайт — путь, соседи — https', () => {
    expect(FAMILY_PRODUCTS.map(p => [p.code, p.label, p.to])).toEqual([
      ['ui', 'UI', 'https://b24-ui.bx-shef.by/'],
      ['sdk', 'JS SDK', '/'],
      ['icons', 'Icons', 'https://b24-icons.bx-shef.by/']
    ])
    expect(CURRENT_PRODUCT).toBe('sdk')
  })

  it('компонент: навигация с подписью, ссылки, aria-current только у текущего, без клиентских условий', () => {
    const vue = read('docs/app/components/header/FamilySwitch.vue')
    expect(vue).toMatch(/<nav[\s\S]*aria-label="[^"]+"/)
    expect(vue).toContain(':aria-current="product.code === CURRENT_PRODUCT ? \'page\' : undefined"')
    expect(vue).not.toMatch(/ClientOnly|onMounted|import\.meta\.client|window\./)
  })

  it('шапка: рядом с логотипом на всех ширинах от lg, как у UI (#178); на телефоне — вверху шторки', () => {
    const header = read('docs/app/components/header/Header.vue')
    expect(header).toContain('<div class="hidden lg:block ms-1">\n        <HeaderFamilySwitch />')
    // Переключатель помещается рядом с меню только потому, что в шапке четыре пункта:
    // разделы документации живут в боковом меню /docs (layouts/docs.vue), а не в шапке
    const useHeader = read('docs/app/composables/useHeader.ts')
    const desktop = useHeader.slice(useHeader.indexOf('const desktopLinks'), useHeader.indexOf('const sectionLinks'))
    expect(desktop.match(/label: '/g)).toHaveLength(4)
    expect(read('docs/app/layouts/docs.vue')).toContain(':items="sectionLinks"')
    expect(header).toMatch(/<HeaderFamilySwitch \/>/)
    expect(read('docs/app/components/header/HeaderBody.vue')).toMatch(/<template>\s*<HeaderFamilySwitch block/)
  })
})
