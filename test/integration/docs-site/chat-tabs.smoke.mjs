// PLAYWRIGHT_CORE=/path/to/playwright-core CHROME_PATH=/usr/bin/chromium node test/integration/docs-site/chat-tabs.smoke.mjs http://127.0.0.1:3000
import assert from 'node:assert/strict'
import { setTimeout } from 'node:timers/promises'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_CORE ?? 'playwright-core')

const site = process.argv[2]
assert.ok(site, 'Укажите адрес сайта документации')

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })

try {
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 1440, height: 880 }
  })
  const first = await context.newPage()
  const second = await context.newPage()
  const requests = []
  let storedWhileWaiting
  let active = 0
  let maxActive = 0

  await context.addInitScript(() => localStorage.setItem('chat-open', 'true'))
  await context.route('**/api/ai/status', route => route.fulfill({ json: { enabled: true } }))
  await context.route('**/api/ai', async (route) => {
    const origin = route.request().frame().page() === first ? 'first' : 'second'
    const question = route.request().postDataJSON().messages.at(-1).parts[0].text
    const number = requests.push({ origin, question })
    maxActive = Math.max(maxActive, ++active)
    const answer = `Ответ QA ${origin} ${number}`

    // При регрессии вторая вкладка успевает ответить, пока первая ещё ждёт.
    if (origin === 'first') await setTimeout(1000)
    if (origin === 'first' && number <= 2 && storedWhileWaiting === undefined) {
      storedWhileWaiting = await second.evaluate(() => JSON.parse(localStorage.getItem('chat-messages') ?? '[]'))
    }

    const events = [
      { type: 'start', messageId: `reply-${number}` },
      { type: 'text-start', id: 'text' },
      { type: 'text-delta', id: 'text', delta: answer },
      { type: 'text-end', id: 'text' },
      { type: 'finish', finishReason: 'stop' }
    ]
    active--
    await route.fulfill({
      headers: { 'Content-Type': 'text/event-stream', 'x-vercel-ai-ui-message-stream': 'v1' },
      body: events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('') + 'data: [DONE]\n\n'
    })
  })

  const path = new URL('/docs/getting-started/', site).href
  await Promise.all([first.goto(path), second.goto(path)])
  for (const page of [first, second]) {
    await page.locator('aside:has(.docs-chat)').getByPlaceholder('Задайте вопрос…').waitFor()
  }

  await first.getByRole('button', { name: 'Объяснить с AI', exact: true }).click()

  for (const page of [first, second]) {
    const chat = page.locator('aside:has(.docs-chat)')
    await chat.getByText(/^Ответ QA first \d+$/).first().waitFor()
  }

  assert.deepEqual(requests.map(request => request.origin), ['first'], 'Один вопрос должна отправить только первая вкладка')
  assert.deepEqual(storedWhileWaiting, [], 'Незавершённый вопрос ещё не попадает в общую историю')
  for (const page of [first, second]) {
    const answers = page.locator('aside:has(.docs-chat) [data-slot="content"]').filter({ hasText: 'Ответ QA' })
    assert.deepEqual(await answers.allTextContents(), ['Ответ QA first 1'])
  }

  const chat = first.locator('aside:has(.docs-chat)')
  const input = chat.getByPlaceholder('Задайте вопрос…')
  await input.fill('Первый вопрос')
  await input.press('Enter')

  for (const question of ['Второй вопрос', 'Третий вопрос']) {
    await input.fill(question)
    await input.press('Enter')
  }

  await chat.getByText('Ответ QA first 4', { exact: true }).waitFor()
  assert.deepEqual(requests.slice(1).map(request => request.question), ['Первый вопрос', 'Второй вопрос', 'Третий вопрос'])
  assert.equal(maxActive, 1, 'Чат отправляет следующий вопрос после завершения предыдущего запроса')
  console.log('Один ответ в обеих вкладках. Вопросы из очереди отправлены последовательно.')
} finally {
  await browser.close()
}
