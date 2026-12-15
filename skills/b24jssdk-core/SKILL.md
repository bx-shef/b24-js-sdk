---
name: b24jssdk-core
description: Выбор и инициализация нужной точки входа b24jssdk (B24Hook для бэкендов, B24Frame для приложений во фрейме, B24OAuth для приложений, установленных по OAuth), настройка логирования, обработка ошибок и настройка повторов менеджера ограничений (hardErrorCodes, softErrorCodes, retryOnNetworkError). Загружайте первым при генерации любого кода на b24jssdk. Используйте также на просьбы «подключить SDK к Битрикс24», «вебхук», «входящий вебхук», «токен приложения», «инициализировать клиент», «обработка ошибок REST», «логирование запросов».
---

# Ядро b24jssdk

Три точки входа используют один и тот же REST API, доступный через `$b24.actions.v{2,3}.*`. Выбирайте по тому, **где выполняется код**:

| Точка входа | Где | Источник авторизации |
| --- | --- | --- |
| `B24Hook` | Node.js / скрипты / serverless | URL входящего вебхука (`/rest/<userId>/<secret>`) |
| `B24Frame` | Браузер, **внутри** iframe встройки (placement) Битрикс24 | рукопожатие через `postMessage` с родительским окном |
| `B24OAuth` | Серверная часть приложения Битрикс24, установленного по OAuth | `accessToken` + `refreshToken` из событий установки Битрикс24 |

> После инициализации пишите остальной код против абстрактного типа `TypeB24`, чтобы одна и та же логика работала с любой из трёх.

**Сверяйтесь с документацией SDK, а не с памятью модели.** Сайт <https://b24-js-sdk.bx-shef.by> работает как MCP-сервер: `https://b24-js-sdk.bx-shef.by/mcp/` (поиск по документации, текст страниц, примеры кода; подключение — [страница MCP-сервера](https://b24-js-sdk.bx-shef.by/docs/getting-started/ai/mcp/)). Без MCP начните с [`llms.txt`](https://b24-js-sdk.bx-shef.by/llms.txt) (оглавление со ссылками на Markdown-версии страниц). [`llms-full.txt`](https://b24-js-sdk.bx-shef.by/llms-full.txt) — вся документация одним большим файлом: читайте его частями, а не целиком. Если навык и документация расходятся, верьте документации.

## B24Hook (бэкенд / скрипты)

```ts
import { B24Hook, ConsoleV2Handler, LogLevel, Logger } from '@bxshefby/b24jssdk'

// Node, so the handler is created explicitly with `useStyles: false`; the
// browser factory below emits CSS styling a terminal prints as literal noise.
const logger = Logger.create('Srv')
logger.pushHandler(new ConsoleV2Handler(LogLevel.INFO, { useStyles: false }))

const $b24 = B24Hook.fromWebhookUrl(
  // Format: https://<portal>.bitrix24.<tld>/rest/<userId>/<secret>
  process.env.B24_HOOK!
)

const me = await $b24.actions.v2.call.make<{ NAME: string; ID: number }>({
  method: 'profile',
  requestId: 'profile-1'
})
logger.info(`Hello, ${me.getData()!.result.NAME}`)
```

Альтернативный конструктор (части задаются вручную):

```ts
import { B24Hook } from '@bxshefby/b24jssdk'
const $b24 = new B24Hook({
  b24Url: 'https://your_domain.bitrix24.com',
  userId: 1,
  secret: 'k32t88gf3azpmwv3'
})
```

Примечания:

- Используйте `B24Hook` только на стороне сервера. URL вебхука содержит долгоживущий секрет.
- Поддерживаемый Node: `>=22` (Node 20 исключён в 3.0.0 — он EOL).

## B24Frame (приложение во фрейме)

```ts
import { initializeB24Frame, LoggerFactory, type B24Frame } from '@bxshefby/b24jssdk'

const logger = LoggerFactory.createForBrowser('App', import.meta.env?.DEV === true)
let $b24: B24Frame

async function boot() {
  $b24 = await initializeB24Frame()
  // The frame handles auth transparently; refresh on 401 is automatic.
  // If you pass the token to your OWN backend instead of calling through $b24,
  // that path never runs — use `initializeB24Frame({ keepAuthFresh: true })`.
  // See the `b24jssdk-frame-ui` skill.
}

function teardown() {
  $b24?.destroy()
}
```

`initializeB24Frame()` дедуплицирует параллельные вызовы — его безопасно ожидать из нескольких мест.

**Если приложение находится в режиме установки, завершите установку.** Пока не вызван `installFinish()`,
портал считает приложение наполовину установленным и **не доставляет ему событий** —
обработчики ботов, обработчики `event.bind` и другие исходящие вызовы не приходят, и
ничто громко об этом не сообщает:

```ts
if ($b24.isInstallMode) {
  // provision whatever the app needs, then finish — the portal reloads the page
  // in response, so this is the last statement of the flow.
  await $b24.installFinish()
}
```

Полное правило см. в навыке `b24jssdk-frame-ui`. Учтите, что это шаг **жизненного цикла**,
а не безопасности — эндпоинт установки/удаления по OAuth всё равно проверяет
`application_token` (см. чек-лист безопасности ниже).

## B24OAuth (серверная часть OAuth-приложения)

Если сервер приложения сам хранит и обновляет токены, в ветке разработки используйте `B24OAuth.fromAccessToken({ clientEndpoint, accessToken, refresh }, options)`. Передавайте доверенный HTTPS-адрес REST и функцию, возвращающую новый токен для того же пользователя и портала. В этом режиме не вызывайте `setCallbackRefreshAuth` и `setCustomRefreshAuth`. Фабрики нет в 3.4.2.

Для обычного OAuth с секретом и refresh-токеном действуют следующие правила.

В SDK 3.4.2 нет `B24OAuthTokens`. В ветке разработки для нескольких процессов можно использовать [обмен кода и обновление токенов](https://b24-js-sdk.bx-shef.by/docs/entry-points/oauth/) с общей блокировкой и хранилищем. Задавайте сервер авторизации только из доверенной конфигурации. Не запускайте автоматическую ротацию `B24OAuth` параллельно с этим механизмом для той же сессии.

```ts
import { B24OAuth } from '@bxshefby/b24jssdk'

// `b24OAuthParams` come from the install/refresh events of your Bitrix24 app
// (applicationToken, accessToken, refreshToken, expires, expiresIn, domain, …)
// `oAuthSecret` is your registered app's clientId/clientSecret pair.
const $b24 = new B24OAuth(b24OAuthParams, { clientId, clientSecret })

// Persist refreshed credentials so the next process gets the latest tokens
$b24.setCallbackRefreshAuth(async ({ authData, b24OAuthParams }) => {
  await db.appCredentials.upsert(b24OAuthParams)
})

await $b24.initIsAdmin() // populates auth.isAdmin
```

`B24OAuth` автоматически обновляет токен доступа при 401. **Всегда регистрируйте `setCallbackRefreshAuth` на сервере**, чтобы обновлённые токены сохранялись.

## Логирование

В браузере достаточно одного вызова фабрики:

```ts
import { LoggerFactory } from '@bxshefby/b24jssdk'

const logger = LoggerFactory.createForBrowser('AppName', /* isDev */ true)
```

В Node собирайте логгер явно, чтобы вывод не был оформлен для консоли браузера:

```ts
import { ConsoleV2Handler, LogLevel, Logger } from '@bxshefby/b24jssdk'

const logger = Logger.create('AppName')
logger.pushHandler(new ConsoleV2Handler(LogLevel.INFO, { useStyles: false }))
```

В обоих случаях вызовы логирования одинаковы. **Второй аргумент — объект контекста,
а не второе сообщение** — каждый уровень принимает `(message: string, context?:
Record<string, any>)`, поэтому подставляйте значения в сообщение или передавайте их как
именованные поля:

```ts
logger.info('starting up')
logger.warning('something looks off', { retries: 2 })

try {
  await risky()
} catch (err) {
  // Never `logger.error('failure', err)` — an Error's message and stack are not
  // own enumerable properties, so it serialises to `{}` and the reason is lost.
  logger.error('failure', {
    message: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined
  })
}
```

Обратите внимание: `warning`, а не `warn`. `isDev` включает подробный вывод. Чтобы получать внутренние
трассировки SDK:

```ts
$b24.setLogger(logger)
```

## Обработка ошибок

`actions.v{2,3}.call.make` возвращает `AjaxResult`. Сбои на уровне REST бросают `AjaxError`. Сбои на уровне SDK (неверная версия API для метода и т. п.) бросают `SdkError`.

```ts
import { AjaxError, SdkError } from '@bxshefby/b24jssdk'

async function loadDeal() {
  try {
    const res = await $b24.actions.v2.call.make<{ item: Deal }>({
      method: 'crm.item.get',
      params: { entityTypeId: 2, id: 999_999 }
    })
    if (!res.isSuccess) {
      // Soft errors only (see softErrorCodes below). Most failures throw.
      logger.warning('non-success result', { errors: res.getErrorMessages() })
      return
    }
    return res.getData()!.result.item
  } catch (e) {
    if (e instanceof AjaxError) {
      logger.error('REST error', { code: e.code, status: e.status, message: e.message, requestInfo: e.requestInfo })
      // restApi:v3 only: `e.validation` names the field that failed, which
      // `message` does not. Both `field` and `message` are optional.
      for (const detail of e.validation ?? []) {
        logger.error('invalid field', { field: detail.field, message: detail.message })
      }
    } else if (e instanceof SdkError) {
      logger.error('SDK error', { code: e.code, message: e.message })
    } else {
      throw e
    }
  }
}
```

> **`requestInfo` безопасно логировать, потому что `AjaxError` его очищает, а не
> потому, что вызывающий код аккуратен.** Его конструктор пропускает параметры запроса через
> `redactSensitiveParams`, заменяя `auth`, `token`, `secret`, `access_token`,
> `refresh_token`, `client_secret`, `application_token`, `password`, `sessid`,
> `key` и `signature` на `***REDACTED***`. Поэтому не пересобирайте этот контекст вручную из
> исходных параметров — вручную собранный `{ method, params }` ничего этого не наследует
> и занесёт в лог действующие учётные данные.

Коды AjaxError и SdkError, включая ответ портала с пустым кодом, разобраны в [справочнике по ошибкам](retry-policy.md#коды-ошибок).

## Настройка повторов / поведения при выбросе ошибок

Менеджер ограничений решает, как неудачный вызов дойдёт до вас: **hard** означает, что промис отклоняется и вы ловите `AjaxError`; **soft** означает, что он завершается успешно, а `response.isSuccess === false`. Это способ доставки, а не серьёзность — ни то ни другое не влияет на повторы (любой 4xx, кроме 408/429, останавливает повторы в обоих случаях), и **всё, что не отнесено к soft, бросается**, включая коды, которых нет в списках.

По умолчанию закреплены известные коды Битрикс24; расширяйте для своего приложения через `RestrictionParams`.

```ts
import { B24Hook, ParamsFactory, ApiVersion } from '@bxshefby/b24jssdk'

const $b24 = B24Hook.fromWebhookUrl(process.env.B24_HOOK!)

await $b24.setRestrictionManagerParams({
  ...ParamsFactory.getDefault(),

  // Codes that must throw immediately (no retry). Use for business-specific
  // error codes that the SDK doesn't know about — otherwise the SDK treats
  // unknown codes as transient and retries with backoff.
  hardErrorCodes: [
    'DOCUMENT_GENERATOR_ALREADY_IN_QUEUE',
    'MY_APP_BAD_PAYLOAD'
  ],

  // Codes that should be returned in AjaxResult as soft errors instead of
  // thrown — useful when you want control-flow on a specific REST error.
  softErrorCodes: [
    'CUSTOM_VALIDATION_ERROR'
  ],

  // For NON-IDEMPOTENT methods (any *.add, file uploads) — set to false so the
  // SDK does NOT retry on NETWORK_ERROR / REQUEST_TIMEOUT. A client-side
  // timeout doesn't mean the server didn't process the call; retrying creates
  // duplicates.
  retryOnNetworkError: false,

  maxRetries: 3,
  retryDelay: 1_000
})
```

Правила для кодов v3, списки исключений и поведение лимитера описаны в [справочнике по повторам](retry-policy.md).

> **Область действия:** При собственном менеджере `setRestrictionManagerParams` меняет политику одного экземпляра `$b24`. При общем менеджере изменение затрагивает всех его клиентов. Каждый параллельный или последующий вызов на том же `$b24` видит новые параметры, пока вы не зададите их снова. В путях кода, где на одном `$b24` смешиваются идемпотентные чтения и неидемпотентные записи, используйте для неидемпотентного потока отдельный экземпляр `$b24`, а не переключайте политику на лету. В `restApi:v3` есть ответ лучше обоих: передайте `idempotencyKey` самой записи и позвольте порталу дедуплицировать — см. [Idempotency-Key](https://b24-js-sdk.bx-shef.by/docs/actions/call/#idempotency-key). В `restApi:v2`, где портал игнорирует заголовок, остаётся лишь токен идемпотентности для каждого метода плюс ручная сверка.

В ветке разработки для одного `actions.v2.call.make` или `actions.v3.call.make` передавайте `timeout` в миллисекундах и `signal` рядом с `method`. Общий срок включает ожидание лимитов. Отмена не откатывает отправленную запись. Параметр клиента `restrictionManager` объединяет лимиты v2 и v3 для одного сотрудника на одном портале. Изменение политики и сброс такого менеджера затрагивают всех его клиентов.

В 3.4.2 для тяжёлых долгих вызовов увеличьте таймаут axios у базового HTTP-клиента:

```ts
import { ApiVersion } from '@bxshefby/b24jssdk'
const clientAxios = $b24.getHttpClient(ApiVersion.v2).ajaxClient
clientAxios.defaults.timeout = 120_000
```

Есть и второй канал, к которому стоит обратиться, когда настройка должна действовать с первого запроса: `httpOptions` при создании — в
`initializeB24Frame` (запуск фрейма — он пересылает опцию в `B24Frame`
без изменений), `B24Hook`, `B24Hook.fromWebhookUrl` и `B24OAuth`; они накладываются поверх
собственных значений axios по умолчанию в SDK.

```ts
import { B24Hook } from '@bxshefby/b24jssdk'

const b24 = B24Hook.fromWebhookUrl(
  'https://your-portal.bitrix24.com/rest/1/SECRET',
  { httpOptions: { adapter: 'xhr' } }
)
```

Главное назначение — `adapter`. В браузере — или в воркере, который SDK здесь
рассматривает так же, — он просит у axios `fetch`: если оставить как есть, axios перебирает `['xhr', 'http', 'fetch']` и берёт XHR по порядку в списке,
а не по достоинствам; вне браузера он ничего не запрашивает. Передайте `{ adapter: 'xhr' }`, чтобы
вернуться назад, — это же ответ для набора тестов на `jsdom`, где тестовый двойник подменяет
`XMLHttpRequest`.

`httpOptions` — узкий срез `AxiosRequestConfig` (`TypeHttpOptions`):
`adapter`, `timeout`, `timeoutErrorMessage`, `proxy`, `httpAgent`, `httpsAgent`,
`maxRedirects`, `maxContentLength`, `maxBodyLength`, `decompress`,
`withCredentials`. `baseURL`, `transformRequest`, `paramsSerializer`
и `validateStatus` — это то, как SDK достаёт до портала, и их там нет:
ключ вне списка отбрасывается при создании, а его имя логируется
(предупреждение читается как `httpOptions: keys not accepted at construction were
dropped`), поскольку тип не может остановить значение, пришедшее через переменную или
из чистого JavaScript. `headers` тоже не предлагается — тип его отклоняет, —
хотя транспорт по-прежнему сливает его, если он дошёл из нетипизированного кода, как
это делалось с #144. Всё это остаётся доступным через `defaults` выше, где это
выглядит как осознанное действие.

Список отсекает то, что случайно ломает SDK; это не граница
безопасности. `adapter` заменяет весь транспорт, а `proxy` / `httpAgent` направляют
трафик с токенами туда, куда укажет вызывающий, — оба в списке,
потому что `adapter` и есть то, ради чего опция существует. И она действует только на два REST-транспорта: клиент обновления токена OAuth собирает собственный экземпляр axios, поэтому
`adapter`, `timeout` и `proxy` не применяются к запросу, который отправляет
`client_secret` на сервер OAuth. Обратите внимание, что `defaults.headers['Content-Type']` больше не меняет
трафик SDK: SDK указывает тип содержимого JSON в каждом запросе (почему это важно, см. навык
`b24jssdk-filtering`).

## Лимиты Enterprise

`LicenseManager` (из `useB24Helper`) автоматически подставляет параметры ограничений для enterprise, если портал enterprise. Вручную:

```ts
import { ParamsFactory } from '@bxshefby/b24jssdk'

await $b24.setRestrictionManagerParams(ParamsFactory.getEnterprise())
```

## Чек-лист безопасности для рецептов-приёмников событий

Перед подключением обработчика проверьте [источник событий, авторизацию и журналирование](event-handlers.md).

## Выбор имён методов

Выберите метод и версию REST по [таблице модулей](method-names.md).

## Если вы не знаете, с какой точкой входа имеете дело

Пишите функции против `TypeB24`:

```ts
import type { TypeB24 } from '@bxshefby/b24jssdk'
import { EnumCrmEntityTypeId } from '@bxshefby/b24jssdk'

interface Deal { id: number; title: string }

export async function loadDeal($b24: TypeB24, id: number): Promise<Deal> {
  const res = await $b24.actions.v2.call.make<{ item: Deal }>({
    method: 'crm.item.get',
    params: { entityTypeId: EnumCrmEntityTypeId.deal, id }
  })
  if (!res.isSuccess) throw new Error(res.getErrorMessages().join('; '))
  return res.getData()!.result.item
}
```

Один и тот же `loadDeal` работает без изменений с `B24Hook`, `B24Frame` и `B24OAuth`.
