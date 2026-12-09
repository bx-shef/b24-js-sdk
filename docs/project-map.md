# Карта проекта bx-shef/b24-js-sdk

<sub>Последняя сверка: 2026-12-09. Сверять не реже раза в 14 дней и в каждом PR, который меняет состояние (выпуск, сайт, крупная задача).</sub>

Срез: что это, как проверить, где мы, что дальше, что ждёт владельца. Цели экосистемы — [bx-shef/ecosystem](https://github.com/bx-shef/ecosystem) (`GOALS.md`, `ROADMAP.md`); здесь только этот репозиторий. Вопросы владельцу — `.claude/owner-questions.md`. С соседями — только через issue в их репозиториях.

## Что это

Форк [bitrix24/b24jssdk](https://github.com/bitrix24/b24jssdk) — JS/TS SDK для REST API Битрикс24 — со своими пакетами в npm, русской документацией, сайтом, MCP-сервером и навыками для AI-агентов. С родителем синхронизируемся по одному коммиту (`.sync/`); свои правки держат сторожевые тесты (`scripts/__tests__/fork-guards.test.mjs`).

**Цель на 09–11.12.2026** (дорожная карта экосистемы): надёжный SDK и качественная работа с AI — MCP, навыки, документация HTML и Markdown согласованы с API; сквозной пример UI + SDK + Icons работает.

**Основная функция и её проверка:** вызовы REST API Битрикс24 (`call`, `callList`/`fetchList`, `batch`, `batchByChunk`, `deferredBatch` v3), авторизация (вебхук, фрейм, OAuth), Pull. Проверка — живые тесты на тестовом портале (workflow `live-tests.yml`, ручной запуск из `main`, секрет `B24_HOOK`).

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

| Что | Состояние на 2026-12-09 |
| --- | --- |
| Пакеты npm | `@bxshefby/b24jssdk` и `@bxshefby/b24jssdk-nuxt` **3.4.1**, с provenance; `.release-please-manifest.json` — 3.4.1. Открыт PR выпуска 3.4.2 (#244, только сайт) |
| Сайт | <https://b24-js-sdk.bx-shef.by>, `@bxshefby/b24ui-nuxt` 2.21.1, русский поиск из нескольких слов (#231, #242, #245) |
| Для AI | MCP `/mcp` — 5 инструментов, 2 промпта; навыки `skills/` и `/.well-known/skills/`; `llms.txt`, `llms-full.txt`; чат DeepSeek на сайте |
| Живые тесты | Последний прогон из `main` 07.12 зелёный: SDK 67 из 68 (1 пропущен), навыки 23 из 23 — [47803548723](https://github.com/bx-shef/b24-js-sdk/actions/runs/47803548723). `deferredBatch` с повтором скачивания (#230, #234). **С 09.12 портал отвечает на любой вызов REST `FEATURE_NOT_AVAILABLE_ON_CURRENT_PLAN`** (тариф) — живые тесты остановлены предпроверкой |
| Ночная проверка повторов `smoke-retry.yml` | Не работает: job ограничен репозиторием родителя, каждую ночь — skipped |
| Синхронизация с родителем | Каждый понедельник, правила — `.sync/PORTING.md` |
| Соседи | UI — [bx-shef/b24-ui](https://github.com/bx-shef/b24-ui), иконки — [bx-shef/b24-icons](https://github.com/bx-shef/b24-icons); их правки делают их сессии |

## Что дальше

Аудит BX-SHEF 08–09.12 (сопровождение — #237, родитель — bx-shef/b24-ui#304):

- Карта проекта и противоречия `AGENTS.md` — #240.
- MCP и навыки — #236; Markdown-версии страниц и `llms-full.txt` — #238.
- Сайт: 320 px, ссылки, контраст — #235; контраст кода и шапка — #239; значки и `theme-color` — #241.
- Выпуск без ручного подтверждения проверок — #221.

Запросы к API SDK от Tools AI MCP: автовыбор REST v3 (#246), OAuth только по access (#247), обмен кода и refresh с внешней блокировкой (#248), исходная ошибка портала в `AjaxError` (#249), таймаут и `AbortSignal` на вызов (#250), безопасное скачивание файла (#251).

Долгие: размер пакета (#198), Pull — удалить вшитый protobuf (#186, не раньше конца января 2027), переделка Pull-клиента (#61).

## Ждёт решения или действия владельца

- Тестовый портал: REST недоступен на текущем тарифе (09.12) — продлить тариф или дать вебхук другого портала (секрет `B24_HOOK`). Без этого живые тесты не идут.
- Выпуск 3.4.2 (#244) — разрешение на публикацию.
- #221 — GitHub App для PR выпуска: создать приложение и выбрать вариант защиты от двойной публикации.
- Доступ к коду ядра Битрикс24 — нужен для #61.

## Известные ограничения

- Живые тесты запускаются только вручную и только из `main`; с серверов GitHub соединение с одним из адресов портала бывает медленным 5–68 с (#230) — SDK это переживает повторами.
- Визуальные системные правки сайта (контраст, оверлеи) приходят из B24 UI; локальных переопределений не заводим.
