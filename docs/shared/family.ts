/**
 * Продукты линейки для переключателя в шапке (#134, B2) — тот же список и подписи, что у b24-ui
 * (bx-shef/b24-ui#138, docs/shared/family.ts). Без Nuxt-рантайма: компонент только рисует этот список.
 */

export interface FamilyProduct {
  /** Код продукта (data-product). */
  code: 'ui' | 'sdk' | 'icons'
  /** Подпись в переключателе. */
  label: string
  /** Адрес: свой сайт — путь, соседи — полный https-адрес. */
  to: string
  /** Что делает продукт — для подсказки и экранного диктора. */
  title: string
}

/** Продукт, на сайте которого мы находимся. */
export const CURRENT_PRODUCT: FamilyProduct['code'] = 'sdk'

export const FAMILY_PRODUCTS: readonly FamilyProduct[] = [
  { code: 'ui', label: 'UI', to: 'https://b24-ui.bx-shef.by/', title: 'Bitrix24 UI — компоненты для приложений' },
  { code: 'sdk', label: 'JS SDK', to: '/', title: 'B24 JS SDK — работа с REST API Битрикс24' },
  { code: 'icons', label: 'Icons', to: 'https://b24-icons.bx-shef.by/', title: 'B24 Icons — иконки в стиле Битрикс24' }
]
