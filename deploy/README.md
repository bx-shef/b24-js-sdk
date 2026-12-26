# Публикация сайта документации

Сайт — Nuxt-приложение `docs/` в режиме Node-сервера: страницы, `llms.txt`, навыки
(`/.well-known/skills/`), MCP-сервер (`/mcp/`) и чат помощника на DeepSeek. Схема та же, что у
соседних сайтов: образ в ghcr.io, на сервере — compose за общим прокси (на сервере bx-shef — обычный nginx,
см. «Сервер»), обновляет общий Watchtower.

## Образ

- `deploy/Dockerfile`, контекст — корень репозитория. Сборка: `pnpm install`, подготовка пакетов,
  `pnpm run docs:build`. В образе только `docs/.output`, процесс от `node`, порт 3000.
- Воркфлоу `.github/workflows/docs-image.yml`: на PR — сборка и дымовая проверка; на push в `main` —
  публикация `ghcr.io/bx-shef/b24-js-sdk-docs:latest` и `:sha-…`.
- Адрес сайта для sitemap, canonical и og — секрет репозитория `DOCS_SITE_URL` (или переменная
  `SITE_URL`; Settings → Secrets and variables → Actions). Пусто — ссылки относительные.
- MCP включён при сборке (`NUXT_MCP_ENABLED=true`). Чат включён при сборке флагом
  `NUXT_PUBLIC_BX_ASSISTANT_ENABLED=true`, а показывается, только если при запуске
  `ASSISTANT_ENABLED=true` и задан `DEEPSEEK_API_KEY`. `ASSISTANT_ENABLED=false` выключает и
  серверную часть: `/api/ai` и поиск помощника отвечают 404. Флаг без ключа — чат виден, ответы 503.
- Каждый запрос чата тратит ключ DeepSeek: лимит с одного клиента в минуту
  (`ASSISTANT_RATE_PER_MINUTE`, клиент — по `X-Forwarded-For` от nginx-proxy) и общий за сутки
  (`ASSISTANT_DAILY_LIMIT`).

- Яндекс Метрика — номер счётчика в секрете репозитория `YANDEX_METRIKA_ID`, вшивается в образ при
  сборке; на сервере заменить его можно переменной `NUXT_PUBLIC_YANDEX_METRIKA_ID`. Метрика грузится только после
  согласия посетителя в баннере cookie (`docs/public/cookie-consent.js`, как на посадочных bx-shef),
  без Вебвизора; события сайта (поиск, чат, переключение версии API, действия со страницей) уходят
  целями `reachGoal` (`docs/app/composables/useAnalytics.ts`).

## Отзывы агентов

На сервере документации секрет `FEEDBACK_GITHUB_TOKEN` добавляется в
`/home/bitrix/b24-js-sdk-docs/.env` рядом с `docker-compose.prod.yml`. Файл
должен быть доступен только владельцу. У токена достаточно права
`Issues: Read and write` на `bx-shef/b24-js-sdk`. В этом же файле задайте
`FEEDBACK_GITHUB_REPOSITORY=bx-shef/b24-js-sdk` и `FEEDBACK_ENABLED=true`.
Watchtower подтягивает новый образ, но оставляет установленный `docker-compose.prod.yml`.
Если этот файл старый, контейнер не получит переменные отзывов и том SQLite даже
после пересоздания. Для существующей установки выполните от пользователя `bitrix`:

```sh
cd /home/bitrix/b24-js-sdk-docs
curl -fsSLo install-server.sh https://raw.githubusercontent.com/bx-shef/b24-js-sdk/main/deploy/install-server.sh
bash install-server.sh --update
bash install-server.sh --check-feedback
```

`--update` проверяет новый Compose, оставляет резервную копию предыдущего файла и
обновляет только `sdk-docs`. Если новый контейнер не становится здоровым или
недоступен из прокси, установщик восстанавливает Compose и предыдущий локальный
образ. Существующий `.env` и том сохраняются. Диагностика показывает только
логические значения, в том числе наличие токена, подключение тома `sdk-feedback`
на запись, чтение существующего журнала и пробную запись SQLite в отдельный файл тома.
Сам журнал при диагностике не меняется. При включённом сборе все значения должны
быть `true`. Не удаляйте том через `docker compose down -v`.

Снаружи проверьте [статус сбора](https://b24-js-sdk.bx-shef.by/api/feedback-status)
и `tools/list` на [сервере MCP](https://b24-js-sdk.bx-shef.by/mcp/). Ожидаются
`enabled: true` и `b24-jssdk-submit-feedback`. HTTP 404 на статусе означает, что
сайт ещё обслуживает образ без функции. Ответ `enabled: false` означает, что
функция есть в образе, а её настройки не активны. Для проверки доступности
достаточно `initialize` и `tools/list`; вызов инструмента создаёт публичное issue.

При включённом сборе `b24-jssdk-submit-feedback` принимает отзывы от агентов
согласно разрешениям MCP-клиента. Инструмент создаёт отдельное публичное issue
из категорий и версии SDK. Общий лимит — 25 новых отправок за 24 часа.

Том `sdk-feedback` хранит журнал между перезапусками. Один `feedbackId` соответствует
одному отзыву. При повторе инструмент возвращает известный номер. После потери
ответа он ищет маркер среди открытых и закрытых issues пользователя, которому
принадлежит токен. Пока номер неизвестен, повторный POST блокируется. Сохраняйте
том при обновлениях и используйте один общий журнал. При смене токена сохраняйте
ту же учётную запись, чтобы поиск мог восстановить номер её предыдущих issues.
Чтобы выключить доставку, задайте `FEEDBACK_ENABLED=false` и снова запустите `--update`.

## Сервер

Сайт стоит на сервере bx-shef с 2026-11-27: **https://b24-js-sdk.bx-shef.by**.

Как устроен сервер (так у всех сайтов bx-shef на нём):

- **Прокси** — обычный nginx в контейнере `proxy` (папка `/home/bitrix/b24-proxy`, сеть `proxy-net`), а не
  `nginx-proxy`: сайты он сам не находит. Все сайты — блоками в одном `conf.d/default.conf`; его когда-то
  собирал скрипт `gen.py`, которого на сервере нет, — правки ручные.
- **Сертификаты** — certbot (webroot `/usr/share/nginx/html`, том `b24-ui_html`) кладёт их в том
  `b24_letsencrypt`, копии — в том `b24-ui_certs` под именем домена (`<домен>.crt/.key/.chain.pem/.dhparam.pem`).
  Продление — `renew-certs.sh` по крону (понедельник 04:17) для доменов из его списка `DOMAINS`.
- **Обновление** — Watchtower: новый `:latest` из ghcr ставится сам (метка в compose). Вход в `ghcr.io` на
  сервере уже есть.
- Переменные `VIRTUAL_HOST`/`LETSENCRYPT_*` в compose этим прокси не читаются — они для `nginx-proxy`, если
  сайт переедет на сервер с ним.

**Установка или переезд** — один скрипт [`install-server.sh`](install-server.sh) на сервере от пользователя `bitrix`:

```bash
curl -fsSLO https://raw.githubusercontent.com/bx-shef/b24-js-sdk/main/deploy/install-server.sh && bash install-server.sh
```

Он идемпотентен (повторный запуск ничего не дублирует и доделывает недоделанное), спрашивает ключ DeepSeek
(ввод не виден), поднимает контейнер, выпускает сертификат, дописывает два блока в `default.conf` и добавляет
домен в продление. Перед первой правкой `default.conf` кладёт копию рядом (`.backup-default.conf.<время>`) и при
любом сбое дальше возвращает её — общий конфиг всех сайтов не остаётся полуправленным.

Чему научила первая установка:

- DNS-запись домена должна смотреть на сервер **до** запуска — иначе certbot не пройдёт проверку.
- С самого сервера его внешний адрес может не открываться (`curl` даёт `000`) — проверять снаружи.
- Ответы чата идут потоком: в блоке `:443` нужен `proxy_buffering off`, иначе текст приходит целиком в конце.
- Адрес посетителя прокси передаёт последним в `X-Forwarded-For` (глобальные `proxy_set_header` в начале
  `default.conf`) — на нём держится лимит частоты чата (`NUXT_TRUST_PROXY=true`).
- MCP (`/mcp/`) принимает POST от AI-клиентов; браузер он перенаправляет на страницу «MCP-сервер», `curl` без `Accept: text/html` получает 405.
- **Соседи на этом же сервере из контейнера недоступны по внешнему адресу** (hairpin NAT, #166): запрос из Docker-сети
  на публичный IP своего же хоста висит до таймаута. Чат читает MCP b24-ui, поэтому в compose — `extra_hosts`
  `b24-ui.bx-shef.by:host-gateway` (домен → хост, где прокси слушает 443). Новый сосед, к которому ходит сервер, —
  строка туда же. Сервис в compose называется `sdk-docs`, а не `docs`: имя сервиса становится именем в общей
  сети `proxy-net`, и у b24-ui оно тоже `docs` — одно имя на два контейнера. Проверка из контейнера:

  ```bash
  docker exec b24-js-sdk-docs node -e "fetch('https://b24-ui.bx-shef.by/llms.txt').then(r=>console.log('status',r.status),e=>console.log('error',e.cause||e))"
  ```

Проверка: `https://<домен>/` и `/llms.txt` — 200, на странице есть номер Метрики (`yandexMetrikaId`),
чат отвечает (`POST /api/ai` — поток `data: …`).

## Песочница для живых проверок

Песочница Nuxt (`playgrounds/nuxt`) — для проверок, которые идут только во встройке портала: страница
`/pull-lab` (#115). Образ — `ghcr.io/bx-shef/b24-js-sdk-playground` (workflow `playground-image`). На сервере
от `bitrix`:

```bash
curl -fsSLO https://raw.githubusercontent.com/bx-shef/b24-js-sdk/main/deploy/playground/run.sh && bash run.sh start
```

Скрипт поднимает песочницу и временный https-адрес Cloudflare (`*.trycloudflare.com`, без учётной записи; общий
прокси и DNS не трогаются) и печатает адрес обработчика для локального приложения на портале. После проверки —
`bash run.sh stop`. Ключей в песочнице нет: авторизация — через фрейм портала.
