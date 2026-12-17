import { queryCollection } from '@nuxt/content/server'

export default defineCachedEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const DOMAIN = `${config.public.canonicalUrl}${config.public.baseUrl}`

  const page = await queryCollection(event, 'index').first() as { title?: string, description?: string } | null

  const title = page?.title || 'bx-shef JS SDK'
  const description = page?.description
    || 'Бесплатный TypeScript SDK для REST API Битрикс24. Быстрый старт с вебхуком, фреймом и OAuth. Переход с @bitrix24/b24jssdk на @bxshefby/b24jssdk.'

  const frontmatter = [
    '---',
    `title: ${JSON.stringify(title)}`,
    `description: ${JSON.stringify(description)}`,
    `canonical_url: ${JSON.stringify(DOMAIN)}`,
    `last_updated: ${JSON.stringify(new Date().toISOString().split('T')[0])}`,
    '---',
    ''
  ].join('\n')

  const body = `# ${title}

> ${description}

## О библиотеке

bx-shef JS SDK (\`@bxshefby/b24jssdk\`) — бесплатная библиотека с открытым кодом на JavaScript/TypeScript для REST API Битрикс24. Работает в браузере внутри приложения Битрикс24 (B24Frame), на сервере через входящий вебхук (B24Hook) или OAuth-приложение (B24OAuth) и в любой современной среде JavaScript.

- Три способа авторизации: B24Frame (приложение во фрейме), B24Hook (вебхук), B24OAuth (серверное приложение)
- REST API v2 и v3: одиночные вызовы, обход списков, пакетные запросы
- Пакеты запросов, учёт лимитов и повторы — встроены
- Помощники для профиля, приложения, оплаты, лицензии, валют и настроек
- Подключаемое логирование (в том числе в Telegram) и коды ошибок
- Типы TypeScript с полным автодополнением
- Nuxt, Vue, React, Node.js и сборка UMD

## Установка

- Nuxt: <${DOMAIN}/raw/docs/getting-started/installation/nuxt.md>
- Vue: <${DOMAIN}/raw/docs/getting-started/installation/vue.md>
- React: <${DOMAIN}/raw/docs/getting-started/installation/react.md>
- Node.js: <${DOMAIN}/raw/docs/getting-started/installation/nodejs.md>
- UMD (браузер): <${DOMAIN}/raw/docs/getting-started/installation/umd.md>

## Переход с @bitrix24/b24jssdk

Если у вас уже есть приложение на \`@bitrix24/b24jssdk\`, выберите способ перехода для npm, Nuxt или UMD. Инструкция показывает, какие зависимости и импорты обновить и как проверить результат.

- Миграция: <${DOMAIN}/raw/docs/getting-started/migration/from-bitrix24.md>

## Разделы

- Начало работы: <${DOMAIN}/raw/docs/getting-started.md>
- Действия (call, callList, fetchList, batch…): <${DOMAIN}/raw/docs/actions.md>
- Точки входа (B24Frame, B24Hook, B24OAuth, помощник, Pull): <${DOMAIN}/raw/docs/entry-points.md>
- Инструменты (логгер, лимиты, ядро, утилиты, типы): <${DOMAIN}/raw/docs/tools.md>
- B24Frame (приложение во фрейме): <${DOMAIN}/raw/docs/entry-points/frame.md>
- B24Hook (вебхук): <${DOMAIN}/raw/docs/entry-points/hook.md>
- B24OAuth (серверное приложение): <${DOMAIN}/raw/docs/entry-points/oauth.md>
- Карта сайта: <${DOMAIN}/sitemap.md>
- Индекс для AI: <${DOMAIN}/llms.txt>
- Полная документация для AI: <${DOMAIN}/llms-full.txt>
- MCP-сервер: <${DOMAIN}/mcp/>

## Ссылки

- Сайт: <${DOMAIN}>
- GitHub: <https://github.com/bx-shef/b24-js-sdk>
- Сообщество в Telegram: <https://t.me/bitrix24apps>
`

  setResponseHeader(event, 'Content-Type', 'text/markdown; charset=utf-8')
  setResponseHeader(event, 'Link', `<${DOMAIN}>; rel="canonical", <${DOMAIN}>; rel="alternate"; type="text/html"`)
  return frontmatter + body
}, {
  swr: true,
  maxAge: 60 * 60
})
