// Для проверки полной шапки запустите стенд с NUXT_PUBLIC_BX_ASSISTANT_ENABLED=true.
// PLAYWRIGHT_CORE=/path/to/playwright-core CHROME_PATH=/usr/bin/chromium node test/integration/docs-site/header.smoke.mjs <url>
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_CORE ?? 'playwright-core')
const site = process.argv[2]
assert.ok(site, 'Укажите адрес сайта')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })

try {
  const page = await browser.newPage({ viewport: { width: 375, height: 800 }, hasTouch: true, isMobile: true })
  await page.goto(site)
  const header = page.locator('header').first()
  const home = header.getByRole('link', { name: /bx-shef JS SDK/ }).first()
  const version = header.getByText(/^v\d+\.\d+\.\d+$/).first()
  const search = header.getByRole('button', { name: /Поиск/ })
  const assistant = header.getByRole('button', { name: 'Спросить AI' })
  // Конкретная тема в подписи появляется только после монтирования обработчиков.
  const theme = header.getByRole('button', { name: /Переключить на .* тему/ })
  await theme.waitFor()
  await assistant.waitFor()
  await version.waitFor()
  await page.evaluate(() => document.fonts.ready)

  for (const width of [320, 360, 375, 390, 420, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    const logo = await home.boundingBox()
    const badge = await version.boundingBox()
    const first = await search.boundingBox()
    assert.ok(logo.x + logo.width <= badge.x && badge.x + badge.width <= first.x, `Перенос или наложение версии на ${width}px`)
    if (width < 640) {
      const menu = await header.locator('[data-slot="toggle"]').boundingBox()
      assert.equal(menu.x + menu.width / 2, 26)
      assert.equal(logo.x, 52)
      for (const action of [search, assistant, theme]) {
        const box = await action.boundingBox()
        assert.ok(box && box.width >= 44 && box.height >= 44, `Малая или скрытая кнопка на ${width}px: ${action}`)
      }
    }
    if (width >= 640) {
      const github = header.getByRole('link', { name: 'bx-shef JS SDK на GitHub' })
      assert.equal(await github.getAttribute('href'), 'https://github.com/bx-shef/b24-js-sdk')
      assert.equal(await github.getAttribute('target'), '_blank')
      const box = await github.boundingBox()
      assert.ok(box && box.width >= 44 && box.height >= 44)
    }
    for (const action of await header.locator('button:visible, a:visible').all()) {
      const box = await action.boundingBox()
      assert.ok(box.x >= 0 && box.x + box.width <= width, `Действие за краем на ${width}px`)
    }
  }

  await page.setViewportSize({ width: 1024, height: 800 })
  await header.locator('[data-slot="toggle"]').click()
  await page.locator('[role="dialog"] [data-family-switch]').first().waitFor()
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.waitForFunction(() => getComputedStyle(document.body).pointerEvents !== 'none')
  await search.click({ trial: true })

  await page.setViewportSize({ width: 375, height: 800 })
  await search.focus()
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.activeElement?.matches('input[placeholder^="Поиск по документации"]'))

  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await desktop.goto(site)
  const bar = desktop.locator('header').first()
  const desktopGithub = bar.getByRole('link', { name: 'bx-shef JS SDK на GitHub' })
  const magnifier = bar.getByRole('button', { name: /Поиск/ })
  // При сенсорном вводе min-size скрывает разницу между обычной и маленькой кнопкой.
  const appearance = async action => action.evaluate((el) => {
    const icon = el.querySelector('[data-slot="leadingIcon"]')
    return [el.offsetWidth, el.offsetHeight, icon.getBoundingClientRect().width, getComputedStyle(icon).color, getComputedStyle(el).backgroundColor]
  })
  assert.deepEqual(await appearance(desktopGithub), await appearance(magnifier))
} finally {
  await browser.close()
}
