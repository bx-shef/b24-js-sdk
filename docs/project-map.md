# Карта проекта bx-shef/b24-js-sdk

<sub>Последняя сверка: 2026-12-23. Сверять не реже раза в 14 дней и в каждом PR, который меняет состояние (выпуск, сайт, крупная задача).</sub>

Срез: что это, как проверить, где мы, что дальше, что ждёт владельца. Цели экосистемы — [bx-shef/ecosystem](https://github.com/bx-shef/ecosystem) (`GOALS.md`, `ROADMAP.md`); здесь только этот репозиторий. Вопросы владельцу — `.claude/owner-questions.md`. С соседями — только через issue в их репозиториях.

В разработке [B24VibeFrame #349](https://github.com/bx-shef/b24-js-sdk/issues/349). Пример Starter в `examples/vibe-starter` загружает страницы сделок по `hasMore`. Локальные тесты проверяют пустую страницу, истечение сессии и изоляцию двух сотрудников. Проверка в портале с двумя сотрудниками и оценка нативного REST остаются открытыми.

## Что это

Форк [bitrix24/b24jssdk](https://github.com/bitrix24/b24jssdk) — JS/TS SDK для REST API Битрикс24 — со своими пакетами в npm, русской документацией, сайтом, MCP-сервером и навыками для AI-агентов. С родителем синхронизируемся по одному коммиту (`.sync/`); свои правки держат сторожевые тесты (`scripts/__tests__/fork-guards.test.mjs`).

**Цель на 09–11.12.2026** (дорожная карта экосистемы): надёжный SDK и качественная работа с AI — MCP, навыки, документация HTML и Markdown согласованы с API; сквозной пример UI + SDK + Icons работает.

**Основная функция и её проверка:** вызовы REST API Битрикс24 (`call`, `callList`/`fetchList`, `batch`, `batchByChunk`, `deferredBatch` v3), авторизация (вебхук, фрейм, OAuth), Pull. Проверка — живые тесты на тестовом портале (workflow `live-tests.yml`, ручной запуск из `main`, секрет `B24_HOOK`).

В SDK 3.8.0 доступен `FilterV3.like`. [#321](https://github.com/bx-shef/b24-js-sdk/issues/321#issuecomment-8035003222) подтвердил шаблоны, пагинацию и отказ для числового поля. [#306](https://github.com/bx-shef/b24-js-sdk/issues/306#issuecomment-8035022917) подтвердил ранний отказ с ключом во фрейме, сверку после потери ответа и серверный replay.

## Команды

| Что | Команда |
| --- | --- |
| Установка | `pnpm install` (pnpm 12, Node 22 или 24) |
| Подготовка всех пакетов | `pnpm run dev:prepare` |
| Линтер кода и Markdown | `pnpm run lint`, `pnpm run lint:md` |
| Типы (всё) | `pnpm run typecheck` |
| Unit-тесты SDK | `pnpm run package-jssdk:test:run-unit`, `package-jssdk:test:run-types` |
| Тесты навыков | `pnpm run skills:test` (живые — `skills:verify`) |
| Тесты скриптов и сторожей | `node --test --test-concurrency=1 "scripts/__tests__/**/*.test.mjs"` |
| Проверка документации | `pnpm run docs:lint` |
| Сайт локально | `pnpm run docs:dev`; сборка — `pnpm run docs:generate` |
| Уровень ревью PR | `git diff --name-only origin/main...HEAD \| bash tools/review-tier.sh --action` |

Всё это, кроме живых тестов, гоняет CI (`.github/workflows/ci.yml`) на каждом PR.

## Структура

| Что | Где |
| --- | --- |
| SDK | `packages/jssdk` (`@bxshefby/b24jssdk`), Nuxt-модуль — `packages/jssdk-nuxt` |
| Сайт документации | `docs/` (Nuxt, `@bxshefby/b24ui-nuxt`), статьи — `docs/content/docs/`, MCP-сервер — `docs/server/mcp/` |
| Навыки для агентов | `skills/` (7 навыков, рецепты — `skills/b24jssdk-recipes`) |
| Песочницы | `playgrounds/nuxt` (сквозной пример UI + SDK + Icons), `playgrounds/cli` |
| Правила | `AGENTS.md`, `.github/contributing/`, `RELEASING.md` |
| Синхронизация с родителем | `.sync/PORTING.md`, `.sync/b24jssdk.json`, `.sync/docs-map.json`, `.sync/log/` |
| Сервер сайта | `deploy/` (`install-server.sh`, `README.md`), образ — `.github/workflows/docs-image.yml` |

## Окружение

- Сайт: `docs/.env.example` — `DEEPSEEK_API_KEY` (чат), `NUXT_MCP_ENABLED`, `NUXT_ALLOWED_HOSTS`, `NUXT_PUBLIC_USE_AI`, `NUXT_PUBLIC_SITE_URL`, `NUXT_PUBLIC_BASE_URL`, `NUXT_PUBLIC_CANONICAL_URL`, `NUXT_PUBLIC_GIT_URL`.
- Живые тесты: секрет репозитория `B24_HOOK` (вебхук тестового портала, живёт около 15 дней; напоминание о замене — запланированная задача 1, 15 и 29 числа).
- Публикация npm — OIDC trusted publishing, токена нет.

## Выкладка и ревизия

- **npm:** release-please копит изменения в PR `chore(main): release X.Y.Z`; после слияния ставит тег, и `release-please.yml` по цепочке публикует `@bxshefby/b24jssdk`, затем `@bxshefby/b24jssdk-nuxt` (`RELEASING.md`). Выпуск — только с разрешения владельца.
- **Сайт:** каждый push в `main` собирает образ (`docs-image.yml`), сервер обновляет Watchtower за несколько минут (`deploy/README.md`). Номер сборки — в подвале сайта.

## Где мы

Сбор обезличенных отзывов агентов включается на сервере документации. Настройка токена, переключателя и сохраняемого журнала отправок описана в [инструкции по выкладке](../deploy/README.md#отзывы-агентов).

В [историческом руководстве по миграции v0 → v1](https://b24-js-sdk.bx-shef.by/docs/getting-started/migration/v1) зафиксирована версия удаления старых методов REST. В том числе `callBatch` и `callBatchByChunk` удалены в исходном SDK 3.0.0 и отсутствуют в нашем пакете с 3.1.0. Актуальные замены для REST v2 — `actions.v2.batch.make` и `actions.v2.batchByChunk.make`. [#312](https://github.com/bx-shef/b24-js-sdk/issues/312)

| Что | Состояние на 2026-12-10 |
| --- | --- |
| Пакеты npm | `@bxshefby/b24jssdk` и `@bxshefby/b24jssdk-nuxt` **3.8.1**, с provenance; в `.release-please-manifest.json` та же версия. Номер в этой строке поднимает PR выпуска release-please <!-- x-release-please-version --> |
| Сайт | <https://b24-js-sdk.bx-shef.by>, `@bxshefby/b24ui-nuxt` 3.2.0 (клавиатурная прокрутка широких таблиц, #237), русский поиск из нескольких слов (#231, #242, #245) |
| Для AI | MCP `/mcp` — 5 инструментов, 2 промпта; навыки `skills/` и `/.well-known/skills/`; `llms.txt`, `llms-full.txt`; чат DeepSeek на сайте |
| Живые тесты | Последний прогон из `main` 09.12 зелёный на новом вебхуке: SDK 67 из 68 (пропущен `parentMessage / FirstTest`: в Node нет родительского iframe, `getB24Frame()` — заглушка) — [48351354966](https://github.com/bx-shef/b24-js-sdk/actions/runs/48351354966). Прежний портал с 09.12 отвечал на любой вызов REST `FEATURE_NOT_AVAILABLE_ON_CURRENT_PLAN` (тариф), секрет `B24_HOOK` заменён владельцем. `deferredBatch` с повтором скачивания (#230, #234). [Навыки 10.12](https://github.com/bx-shef/b24-js-sdk/actions/runs/48478229770) — 23/23 на тестовом портале |
| Ночная проверка повторов `smoke-retry.yml` | Расписание включено (06:17 Минск). [Плановый прогон 17.12](https://github.com/bx-shef/b24-js-sdk/actions/runs/50027162288) прошёл с выполнением живых сценариев. |
| Синхронизация с родителем | Каждый понедельник, правила — `.sync/PORTING.md` |
| Соседи | UI — [bx-shef/b24-ui](https://github.com/bx-shef/b24-ui), иконки — [bx-shef/b24-icons](https://github.com/bx-shef/b24-icons); их правки делают их сессии |

В SDK 3.5.0 для #260 добавлен `actions.planFromV2` с проверкой путей OpenAPI и подготовкой параметров создания отдела. Для списков каталога описан явный запасной вызов с отдельными параметрами и разбором ответов. `humanresources.node.delete` — кандидат для ручной миграции. На синтетических данных облачного портала обе версии вернули один остаток на 7 единиц, при этом `quantityReserved` пришёл как `null` в v2 и `0` в v3. Свойства и явный откат на v2 тоже проверены. [Протокол](https://github.com/bx-shef/b24-js-sdk/issues/260#issuecomment-8030750256). Проверка — `test/integration/core/plan-from-v2.unit.spec.ts`.

Для стадий сделок и смарт-процессов #296 добавляет обход по смещению в `callList` и `fetchList`. Тесты фиксируют плоский фильтр `categoryId` и порядок сервера.

OAuth #297 добавляет проверку `ONAPPINSTALL` до сохранения и привязку OAuth к настроенным адресам портала и сервера авторизации и к `memberId`. Совместимость с доверенными облачными и коробочными адресами проверяется на синтетических данных.

Для OAuth batch v3 [SDK #314](https://github.com/bx-shef/b24-js-sdk/issues/314) закрыт после успешной проверки на штатном коробочном стенде. [Bitrix24 #393](https://github.com/bitrix-tools/b24-rest-docs/issues/393) подтвердил контракт Bearer и `?auth=` для облака и коробки. Настройка Apache/mod_php и диагностика Nginx/PHP-FPM описаны в [справочнике Batch](content/docs/2.actions/3.batch.md) и REST Skill.

## Что дальше

Аудит BX-SHEF 08–09.12 (сопровождение — #237, родитель — bx-shef/b24-ui#304):

- Карта проекта и правила агентов сверены в #252 (#240).
- Живой iframe принят на коробочном стенде по Markdown, MCP и Skills. В каждом прогоне две страницы и 51 уникальный ID в ожидаемом порядке. [Протокол #237](https://github.com/bx-shef/b24-js-sdk/issues/237#issuecomment-7991329018).
- На главной и в её Markdown-версии есть [прямой переход с `@bitrix24/b24jssdk`](https://b24-js-sdk.bx-shef.by/docs/getting-started/migration/from-bitrix24). Руководство описывает npm, Nuxt и UMD и предлагает проверочный вызов REST v2.
- Ссылки на справочник REST в документации, навыках, исходниках SDK и .github проверяет по вторникам workflow apidocs-links (#264).
- #236 и #238 закрыты через #255 и #254. Справочники core и rest вынесены из основных файлов навыков (#257).
- #280 добавил схемы ответов к пяти инструментам и чтение Markdown через `resources/read` (#256). Приёмка сравнивает результат с публичными маршрутами сайта.
- Карточки, Markdown, sitemap и MCP используют общий отбор страниц. Проверка сборки ловит пустые списки, а ссылки с неподдерживаемой схемой в Markdown выводятся текстом (#258).
- В `llms.txt` и `llms-full.txt` пять глав установки входят только в раздел «Установка». Локальная сборка подтвердила совпадение списка из 98 страниц с sitemap и ресурсами MCP (#295).
- Для #235 и #239 проверять на синтетическом сообщении чат Comark: многострочный код использует тёмную палитру на тёмной панели в обеих темах. Для мобильной шапки проверять открытие и закрытие шторки и доступность кнопки темы.
- Сайт: 320 px, ссылки, контраст — #235. В статьях документации палитра Shiki и фон блоков кода следуют теме страницы. В светлой теме у статей и карточек светлые подложки, выноски различаются по назначению в обеих темах, интервалы вокруг блоков REST с кодом согласованы (#239). Мобильный манифест, значок и цвет системной панели — #241.
- Выпуск без ручного подтверждения проверок — #221.

Сквозной пример `/deal-board`: сборка с опубликованными SDK и модулем Nuxt 3.4.2, UI 2.22.0, Icons 0.7.1. В Chromium проверены рукопожатие с тестовым родительским окном, запрос с тестовым токеном, список, пустой ответ, ошибка и открытие вне iframe. В lock-файле монорепозитория UI выбирает Icons 0.7.2 (нормализованный `social-github` на сайте); точные настройки для 0.7.1 — [в рецепте](content/docs/99.examples/13.deal-board-ui.md).

Tools AI MCP на `93dca138` с SDK 3.4.2 прошёл 14/14 тестов транспорта на синтетическом HTTP-сервере. [Результат передан сессии потребителя](https://github.com/bx-shef/toolsai-mcp/issues/314#issuecomment-7575989555). #249 вошёл в 3.4.2.

Запросы к API SDK от Tools AI MCP: автовыбор REST v3 (#246), [OAuth по access-токену](content/docs/3.entry-points/40.oauth.md) через `B24OAuth.fromAccessToken` (#247), [обмен кода и refresh с внешней блокировкой](content/docs/3.entry-points/40.oauth.md) через `B24OAuthTokens` (#248), [таймаут и отмена](content/docs/2.actions/1.call.md) на вызов и общий `RestrictionManager` (#250), [скачивание файла](content/docs/99.examples/5.disk-files.md) через `tools.download` (#251).

Фильтр v2 можно явно преобразовать в условия v3 через `convertFilterV2toV3`. При неподдерживаемом условии исходный фильтр остаётся доступен для вызова v2 (#262).

Долгие: размер пакета (#198), Pull — удалить вшитый protobuf (#186, не раньше конца января 2027), переделка Pull-клиента (#61).

## Ждёт решения или действия владельца

- #221 — GitHub App для PR выпуска: создать приложение и выбрать вариант защиты от двойной публикации.
- Доступ к коду ядра Битрикс24 — нужен для #61.

## Известные ограничения

- Живые тесты запускаются только вручную и только из `main`; с серверов GitHub соединение с одним из адресов портала бывает медленным 5–68 с (#230) — SDK это переживает повторами.
- Системные правки компонентов приходят из B24 UI. Сайт задаёт цвета и интервалы статей в своей теме через слоты B24 UI (#239).

Живая приёмка REST v3/v2 для #286 прошла на тестовом портале: прямой вызов v3, явный переход на v2 при отсутствии метода и пустой список со строковым счётчиком `0` через один batch. Прежний выбор версии сохранён для существующих вызовов. Матрица чтения CRM использует точные POST-пути OpenAPI и подтверждённые ID смарт-процессов. Доступность aggregate зависит от портала: на коробке REST 26.1300.0 в снимке из 516 путей его нет. [Живой прогон](https://github.com/bx-shef/b24-js-sdk/actions/runs/50444890977) · [Справочник](content/docs/2.actions/7.discovering-v3-methods.md).


Для #322 добавлены типизированные `showAlert` и `showNotification` в `B24Frame.placement`. Тесты транспорта проверяют показ, закрытие, отказ и очистку. Nuxt playground показывает события на основной странице приложения и во встройке. Живая приёмка на портале с REST 26.1600.0 остаётся открытой.

Для короткой демонстрации #321 и #322 в Nuxt playground есть отдельная страница `/rest-demo`. Сценарий шаблонного чтения требует заранее проверенных синтетических данных и показывает только число совпадений. Порядок запуска и съёмки описан в [README песочницы](../playgrounds/nuxt/README.md).
