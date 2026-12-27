---
name: b24jssdk-vibecode
description: Приложение Битрикс24 с AI-агентом — на готовом шаблоне Bitrix24 UI и с этим SDK, и как сочетать SDK с HTTP API VibeCode (vibecode.bitrix24.tech). Загружайте на просьбы «вайбкодинг для Битрикс24», «создать приложение с AI», «взять шаблон Bitrix24 UI», «VibeCode», «HTTP API без SDK», «выбрать SDK или VibeCode».
---

# b24jssdk × VibeCode

## Соглашение для новых интеграций (#349)

[Руководство SDK и пример с постраничным чтением](https://b24-js-sdk.bx-shef.by/docs/entry-points/vibe-frame) · [Gateway](https://vibecode.bitrix24.tech/docs/infra/app-runtime) · [Секреты приложения](https://vibecode.bitrix24.tech/docs/applications/app-secrets) · [Поиск сделок](https://vibecode.bitrix24.tech/docs/entities/deals/search)

- Сначала проверьте публичные экспорты установленной версии SDK. Для собственного обработчика Битрикс24 используйте B24Frame. Для приложения за Gateway Вайбкода с поддержкой экспериментального API используйте `initializeB24VibeFrame` и переменную `b24VibeCode` (или `b24`, если контекст однозначен).
- Сохраняйте форму `b24.actions.vibecode.call.make({ method, params })` и стандартный `Result`. Проверяйте `isSuccess` перед `getData()`, обрабатывайте `getErrors()`. Смотрите `examples/vibe-starter` и `docs/content/docs/3.entry-points/35.vibe-frame.md`.
- Сейчас поддержан только поиск `{entity}.search` с параметром `offset`. Для сущностей с одинаковым контрактом расширяйте серверный список `entities` с правами и полями. Не добавляйте в SDK отдельные методы на каждую сущность. Прикладные типы и бизнес-правила держите в приложении. Новый формат запроса требует отдельной проверки совместимости и тестов.
- Используйте `createVibeHandler` только на сервере за доверенным Gateway. Произвольные пути из браузера запрещены. Нативные REST v2/v3 и batch в этом режиме пока отключены.

## Выбор API

VibeCode (`https://vibecode.bitrix24.tech`) — это **отдельный HTTP-сервис**, построенный поверх REST Битрикс24. Он предоставляет JSON Entity API (`/v1/deals`, `/v1/contacts`, …), AI Router (`/v1/chat/completions`, формат OpenAI), веб-поиск (`/v1/search`) и «инфраструктурный» API для размещаемых развёртываний. Это **не** REST Битрикс24.

`@bxshefby/b24jssdk` — тонкая TypeScript-обёртка над **самим REST Битрикс24**. Эти два продукта решают разные задачи и используют разные транспорты.

## Приложение с AI: шаблон, точка входа, SDK

Сценарий семейства — страница [«Создать приложение с AI»](https://b24-ui.bx-shef.by/vibecoding/). Порядок:

1. **Возьмите готовый шаблон, если он подходит.** Каталог — [b24-ui.bx-shef.by/templates/](https://b24-ui.bx-shef.by/templates/) или MCP Bitrix24 UI (`b24-ui-list-templates`): бизнес-шаблоны на Nuxt и Vue (например, starter, dashboard, chat). Список и число шаблонов берите оттуда, а не из этого навыка: каталог пополняется. Код — в `bx-shef/b24-ui-template-<id>`, запуск — по README шаблона.
2. **Не заменяйте то, что в шаблоне уже есть.** Авторизация, серверные маршруты, база данных и сборка шаблона остаются как есть, пока нет причины их менять. SDK добавляется туда, где нужен REST Битрикс24.
3. **Выберите точку входа по архитектуре, а не по шаблону:**

| Где работает код, который ходит в Битрикс24 | Точка входа |
| --- | --- |
| Страница открыта внутри портала (приложение во фрейме, встройка) | `B24Frame` — `initializeB24Frame()`, права текущего сотрудника |
| Сервер, один портал (интеграция, бот, синхронизация) | `B24Hook` — адрес вебхука в переменной окружения, только на сервере |
| Сервер, приложение для многих порталов (Маркет, OAuth) | `B24OAuth` — токены портала хранятся на сервере, обновление — через SDK |

Сквозной пример «интерфейс b24ui + SDK + иконки bx24» в одной странице внутри портала, проверяемый в CI, — [рецепт «Сделки на b24ui»](https://b24-js-sdk.bx-shef.by/docs/examples/deal-board-ui). Иконки отдельно не ставятся: набор `bx24` приходит вместе с b24ui, имя пишется как `i-bx24-<имя>`.

**Тестовые данные — по желанию, не обязательный шаг.** Если портала пока нет, можно собрать экраны на тестовых данных и подключить портал позже ([рецепт](https://b24-js-sdk.bx-shef.by/docs/examples/mock-then-portal)). Если портал есть, подключайте его сразу.

Секреты — только на сервере: адрес вебхука, `client_secret` и токены OAuth не попадают в код браузера, в `appSet` встройки и в репозиторий. Права приложения (scope) — минимально нужные: `crm`, `task` и т. п. по методам, которые вызываются.

## Матрица выбора

| Вы хотите… | Используйте |
| --- | --- |
| Читать/писать сущности Битрикс24 (CRM, задачи, диск, IM) с сервера или из приложения во фрейме | **b24jssdk** (`B24Hook`/`B24Frame`/`B24OAuth`) |
| Чтобы LLM развернула приложение поверх Битрикс24 со своими ключами (`vibe_api_…`/`vibe_app_…`) | **VibeCode** напрямую (без SDK) |
| Использовать размещённый AI Router или прокси веб-поиска Битрикс24 | **VibeCode** напрямую |
| Работать на сервере под управлением VibeCode *и* по-прежнему читать/писать Битрикс24 обычным способом | **Ключ VibeCode для AI/поиска + b24jssdk для Битрикс24** |

Для всего, что связано с Битрикс24, по умолчанию берите b24jssdk. К VibeCode обращайтесь, только когда вам нужны именно AI Router, веб-поиск или инфраструктура VibeCode.

## Почему не стоит смешивать их для вызовов сущностей

Имена полей и диалект фильтров в Entity API отличаются от REST Битрикс24:

| Битрикс24 (b24jssdk) | VibeCode |
| --- | --- |
| `actions.v2.callList.make({ method: 'crm.item.list', params: { entityTypeId: 2, filter: { '>=opportunity': 50000 } }, idKey: 'id', customKeyForResult: 'items' })` | `POST /v1/deals/search`, тело `{ "amount": { "$gte": 50000 } }` |
| Операторы фильтра: `>=`, `<=`, `!`, `%`, `=%` (v2) или `[['fld','>=','v']]` (v3) | В стиле MongoDB: `$gte`, `$lte`, `$ne`, `$contains`, `$in` |
| `phone: [{ VALUE, VALUE_TYPE }]` (множественное значение) | `phone: "+7..."` (часто одна строка) |
| `STAGE_ID` / `stageId` (зависит от версии метода) | всегда camelCase |
| Авторизация: секрет вебхука в URL или токены OAuth | Авторизация: `X-Api-Key: vibe_api_…` (личный ключ); ключ `vibe_app_…` к запросам сущностей добавляет `Authorization: Bearer <токен сессии>` |

Чтобы превратить работающий запрос b24jssdk в тело запроса VibeCode, нужно **переписать** синтаксис операторов и имена полей. Это не бесплатная замена. Выбрав одно, вы сохраняете согласованность кода.

## Шаблон «AI-надстройка» (VibeCode только для AI)

Если у вашего портала есть ключ `vibe_api_…`, а вам нужны только AI Router или веб-поиск, оставьте b24jssdk для Битрикс24 и вызывайте эндпоинты VibeCode обычным `fetch`:

```ts
import {
  B24Hook,
  EnumCrmEntityTypeId,
  type TypeB24
} from '@bxshefby/b24jssdk'

const $b24: TypeB24 = B24Hook.fromWebhookUrl(process.env.B24_HOOK!)

// 1. Read a deal via b24jssdk (Bitrix24 REST)
const dealRes = await $b24.actions.v2.call.make<{ item: { id: number; title: string } }>({
  method: 'crm.item.get',
  params: {
    entityTypeId: EnumCrmEntityTypeId.deal,
    id: 42
  }
})
if (!dealRes.isSuccess) throw new Error(dealRes.getErrorMessages().join('; '))
const deal = dealRes.getData()!.result.item

// 2. Ask the VibeCode AI Router (HTTP, no SDK)
const aiRes = await fetch('https://vibecode.bitrix24.tech/v1/chat/completions', {
  method: 'POST',
  headers: {
    'X-Api-Key': process.env.VIBE_API_KEY!,
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    // `model` можно не указывать — возьмётся модель портала по умолчанию; список — GET /v1/models
    messages: [{ role: 'user', content: `Suggest a follow-up for: ${deal.title}` }]
  })
})
const ai = await aiRes.json()
const advice = ai.choices[0].message.content as string

// 3. Write the result back via b24jssdk
await $b24.actions.v2.call.make({
  method: 'crm.timeline.comment.add',
  params: {
    fields: { ENTITY_ID: 42, ENTITY_TYPE: 'deal', COMMENT: `[AI] ${advice}` }
  }
})
```

Вот и всё: VibeCode — для AI/поиска, b24jssdk — для всего, что связано с Битрикс24. Расширять SDK не нужно; не пытайтесь научить `B24Hook` общаться с `/v1/...`.

## Антипаттерны

- ❌ Подставлять `vibe_api_…` в `B24Hook.fromWebhookUrl()` — он ожидает URL вебхука Битрикс24, а не ключ VibeCode.
- ❌ Передавать фильтры в стиле MongoDB (`$gt`, `$lt`, `$ne`, `$contains`) в `actions.v{2,3}.*.make` — REST Битрикс24 их не понимает и возвращает 400 (v3) или неверные строки (v2 игнорирует неизвестные операторы).
- ❌ Вызывать `/v1/deals/search` из кода во фрейме, а затем `crm.item.list` для тех же сделок «для согласованности». Выберите один источник.
- ❌ Хранить ключ VibeCode в `B24Frame.options.appSet` — опции встройки (placement) видны всем пользователям, имеющим доступ к ней.

## Когда пользователи говорят «VibeCode», а имеют в виду «Битрикс24»

Документация VibeCode иногда ссылается на методы REST Битрикс24 (например, `tasks.task.add`), а иногда — на собственные эндпоинты Entity API (например, `POST /v1/tasks`). Уточните это, прежде чем генерировать код:

- Если в примере есть импорт `'@bxshefby/b24jssdk'` или речь идёт о `B24Hook` / `B24Frame` / `B24OAuth` — используйте SDK.
- Если в примере `fetch('https://vibecode.bitrix24.tech/v1/...')` с `X-Api-Key` — это VibeCode.

Если сомневаетесь, спросите пользователя, на чьей стороне он хочет жить.
