<!-- bx-shef-header:start -->
<p align="center">
  <a href="https://b24-js-sdk.bx-shef.by/"><img src="docs/public/og-image.png" alt="Bitrix24 JS SDK" width="100%"></a>
</p>

<p align="center">
  <a href="https://b24-js-sdk.bx-shef.by/"><img src="https://img.shields.io/badge/Bitrix24-REST%20API-2fc6f6?style=flat&amp;labelColor=121118&amp;color=2fc6f6" alt="Bitrix24 REST API"></a>
  <a href="https://github.com/bx-shef/b24-js-sdk/releases"><img src="https://img.shields.io/github/v/release/bx-shef/b24-js-sdk?style=flat&amp;labelColor=121118&amp;color=4B3CD0" alt="Выпуск GitHub"></a>
  <a href="https://www.npmjs.com/package/@bxshefby/b24jssdk"><img src="https://img.shields.io/npm/v/@bxshefby/b24jssdk?style=flat&amp;labelColor=121118&amp;color=4B3CD0" alt="npm @bxshefby/b24jssdk"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/%D0%9B%D0%B8%D1%86%D0%B5%D0%BD%D0%B7%D0%B8%D1%8F-MIT-4B3CD0?style=flat&amp;labelColor=121118&amp;color=4B3CD0" alt="MIT"></a>
</p>

# Bitrix24 JS SDK — `@bxshefby/b24jssdk`

Клиенты JavaScript и TypeScript для REST API Битрикс24.

[Документация SDK](https://b24-js-sdk.bx-shef.by/)
<!-- bx-shef-header:end -->

## Что умеет

- **B24Frame** — iframe-приложения, встроенные в интерфейс Битрикс24 (токен текущего пользователя используется автоматически)
- **B24Hook** — серверные приложения с постоянным токеном вебхука
- **B24OAuth** — серверные приложения с OAuth 2.0 и обновлением токена

## Установка

**Требования.** Node.js 22+ для серверных приложений и модуля Nuxt.

```bash
pnpm add @bxshefby/b24jssdk
```

Для проектов на Nuxt:

```bash
pnpm add @bxshefby/b24jssdk-nuxt
```

## Переход с пакета Битрикс24

Версия `3.1.0` совместима с `@bitrix24/b24jssdk@3.0.0`: переход — смена имени пакета, код не меняется ([как перейти, в том числе без правки импортов](https://b24-js-sdk.bx-shef.by/docs/getting-started/migration/from-bitrix24/)).

## Быстрый старт

### B24Frame (iframe-приложение)

```ts
import { initializeB24Frame } from '@bxshefby/b24jssdk'

const $b24 = await initializeB24Frame()

const response = await $b24.actions.v2.call.make({
  method: 'user.current',
  requestId: 'get-current-user'
})

if (response.isSuccess) {
  console.log(response.getData())
}

$b24.destroy()
```

### B24Hook (серверный вебхук)

```ts
import { B24Hook } from '@bxshefby/b24jssdk'

const $b24 = B24Hook.fromWebhookUrl(process.env.B24_HOOK!)

const response = await $b24.actions.v2.call.make({
  method: 'user.current',
  requestId: 'get-current-user'
})

if (response.isSuccess) {
  console.log(response.getData())
}

$b24.destroy()
```

### B24OAuth (приложение с OAuth)

```ts
import { B24OAuth } from '@bxshefby/b24jssdk'

const $b24 = new B24OAuth(tokenData, appCredentials)

const response = await $b24.actions.v2.call.make({
  method: 'user.current',
  requestId: 'get-current-user'
})

if (response.isSuccess) {
  console.log(response.getData())
}

$b24.destroy()
```

## Документация

Полная документация: [https://b24-js-sdk.bx-shef.by/](https://b24-js-sdk.bx-shef.by/)

[Демо «Доска сделок»](https://b24-js-sdk.bx-shef.by/docs/examples/deal-board-ui) показывает, как открыть Nuxt playground во фрейме Битрикс24 и загрузить сделки через SDK.

## Для AI-агентов

- **MCP-сервер документации:** `https://b24-js-sdk.bx-shef.by/mcp/` — агент сам находит нужные страницы и примеры. Подключение для Claude Code, Cursor, VS Code и Windsurf — [страница «MCP-сервер»](https://b24-js-sdk.bx-shef.by/docs/getting-started/ai/mcp/). Claude Code:

  ```bash
  claude mcp add --transport http b24-jssdk https://b24-js-sdk.bx-shef.by/mcp/
  ```

- **Навыки** (`SKILL.md` под задачи) — каталог [`skills/`](./skills), [описание](https://b24-js-sdk.bx-shef.by/docs/getting-started/ai/skills/).
- **LLMs.txt** — [`/llms.txt`](https://b24-js-sdk.bx-shef.by/llms.txt) (обзор) и [`/llms-full.txt`](https://b24-js-sdk.bx-shef.by/llms-full.txt) (вся документация).

## Участие в разработке

Руководство для контрибьюторов и AI-агентов — в [AGENTS.md](./AGENTS.md).

## Безопасность

Нашли уязвимость? Сообщите о ней приватно —
[см. SECURITY.md](./SECURITY.md): там же объяснено, что относится к этому репозиторию,
а что — к самому Битрикс24.

## Журнал изменений

См. [CHANGELOG.md](./CHANGELOG.md).

## Лицензия

[MIT](LICENSE). Исходный SDK — [bitrix24/b24jssdk](https://github.com/bitrix24/b24jssdk).

---

<!-- bx-shef-family:start -->
## Другие проекты семейства

| Проект | Назначение |
| --- | --- |
| [Bitrix24 UI](https://b24-ui.bx-shef.by/) | Компоненты Nuxt и Vue для приложений Битрикс24. |
| [Иконки bx24](https://b24-icons.bx-shef.by/) | Коллекция иконок Битрикс24 для Iconify. |
| [Шаблоны Bitrix24 UI](https://b24-ui.bx-shef.by/templates/) | Демонстрационные проекты на Nuxt и Vue. |
<!-- bx-shef-family:end -->
