#!/usr/bin/env bash
# Установка или обновление сайта документации на сервере bx-shef (как он поставлен 2026-11-27).
#
# Сервер: обычный nginx в контейнере `proxy` (папка /home/bitrix/b24-proxy, сеть proxy-net),
# все сайты — в одном conf.d/default.conf, сертификаты — certbot (webroot) → том b24-ui_certs,
# продление — renew-certs.sh по крону (понедельник 04:17) по списку DOMAINS.
#
# Скрипт идемпотентен: повторный запуск ничего не ломает и не дублирует, а недоделанное доделывает.
#   1. папка /home/bitrix/b24-js-sdk-docs: docker-compose.prod.yml из main и .env (спросит ключ DeepSeek);
#   2. контейнер b24-js-sdk-docs в proxy-net (образ ghcr.io/bx-shef/b24-js-sdk-docs:latest);
#   3. блок :80 в default.conf (проверка Let's Encrypt) и сертификат certbot;
#   4. блок :443 (proxy_buffering off — ответы чата идут потоком);
#   5. домен — в DOMAINS скрипта продления (с проверкой, что добавился);
#   6. проверка снаружи — с самого сервера свой внешний адрес может не открываться (это не ошибка).
# Перед первой правкой default.conf кладёт копию в /home/bitrix/b24-proxy/.backup-default.conf.<время>
# и при любом сбое дальше возвращает её; renew-certs.sh — тоже с копией.
#
# Запуск от bitrix: bash install-server.sh — установка, --update — обновление, --check-feedback — диагностика.
set -Eeuo pipefail
D=${DOMAIN:-b24-js-sdk.bx-shef.by}
[[ $D =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]] || { echo "!! недопустимый DOMAIN: $D"; exit 1; }
NAME=b24-js-sdk-docs
DIR=/home/bitrix/b24-js-sdk-docs
P=/home/bitrix/b24-proxy
CONF=$P/conf.d/default.conf
RENEW=$P/renew-certs.sh
RAW=https://raw.githubusercontent.com/bx-shef/b24-js-sdk/main/deploy/docker-compose.prod.yml
STAMP=$(date +%F-%H%M%S)

check_public_llms() {
  local llms
  if ! llms=$(curl -fsS --max-time 15 "https://$D/llms.txt"); then
    echo "С сервера не удалось загрузить https://$D/llms.txt — проверьте снаружи."
  elif grep -qF -- "$D" <<< "$llms"; then
    echo "https://$D/llms.txt — 200, адрес сайта совпадает."
  else
    echo "В llms.txt нет $D — проверьте DOCS_SITE_URL образа."
  fi
}

site_from_proxy() {
  local attempt
  for attempt in 1 2 3 4 5; do
    docker exec proxy wget -T 5 -qO /dev/null "http://$NAME:3000/" >/dev/null 2>&1 && return 0
    sleep 2
  done
  return 1
}

update_site() (
  cd "$DIR"
  [[ -f .env && -f docker-compose.prod.yml ]] || { echo "!! нет существующей установки в $DIR" >&2; exit 1; }
  umask 077
  local next backup old_image restore=''
  old_image=$(docker inspect --format '{{.Image}}' "$NAME")
  [[ $old_image =~ ^sha256:[0-9a-f]{64}$ ]] || { echo "!! не определён образ текущего контейнера" >&2; exit 1; }
  next=$(mktemp .compose-update.XXXXXX)
  trap 'rm -f -- "$next"; if [[ -n "$restore" ]]; then rm -f -- "$restore"; fi' EXIT
  curl -fsSL --max-time 30 -o "$next" "$RAW"
  local -a candidate=(docker compose --env-file .env -f "$next")
  # Ошибка разбора .env может содержать значение строки, поэтому выводим только этап сбоя.
  "${candidate[@]}" config --quiet >/dev/null 2>&1 || { echo "!! проверьте синтаксис Compose и .env" >&2; exit 1; }
  echo 'Загрузка образа sdk-docs'
  "${candidate[@]}" pull sdk-docs >/dev/null 2>&1 || { echo "!! не удалось загрузить образ sdk-docs" >&2; exit 1; }
  backup=$(mktemp "docker-compose.prod.yml.backup.$STAMP.XXXXXX")
  cp docker-compose.prod.yml "$backup"
  mv "$next" docker-compose.prod.yml
  echo 'Обновление контейнера sdk-docs'
  if ! { docker compose --env-file .env -f docker-compose.prod.yml up -d --no-deps --wait --wait-timeout 90 sdk-docs >/dev/null 2>&1 && site_from_proxy; }; then
    cp "$backup" docker-compose.prod.yml
    restore=$(mktemp .compose-rollback.XXXXXX)
    printf 'services:\n  sdk-docs:\n    image: "%s"\n' "$old_image" > "$restore"
    if docker compose --env-file .env -f docker-compose.prod.yml -f "$restore" up -d --no-deps --pull never --wait --wait-timeout 90 sdk-docs >/dev/null 2>&1 && site_from_proxy; then
      echo "!! обновление не прошло. Прежний Compose и локальный образ восстановлены" >&2
    else
      echo "!! не удалось запустить прежний образ. Файл Compose восстановлен из $backup" >&2
    fi
    exit 1
  fi
  echo 'Сайт отвечает через сеть прокси'
  check_public_llms
)

check_feedback() {
  local volume volume_label=''
  volume=$(docker inspect --format '{{range .Mounts}}{{if and (eq .Destination "/app/feedback") (eq .Type "volume") (eq .RW true)}}{{.Name}}{{end}}{{end}}' "$NAME")
  if [[ -n "$volume" ]]; then
    volume_label=$(docker volume inspect --format '{{index .Labels "com.docker.compose.volume"}}' "$volume")
  fi
  docker exec -i "$NAME" node - "$volume_label" <<'NODE'
const { accessSync, constants, existsSync, mkdtempSync, rmSync } = require('node:fs')
const { dirname, join } = require('node:path')
const checks = {
  FEEDBACK_ENABLED: process.env.FEEDBACK_ENABLED === 'true',
  FEEDBACK_GITHUB_REPOSITORY: process.env.FEEDBACK_GITHUB_REPOSITORY === 'bx-shef/b24-js-sdk',
  FEEDBACK_GITHUB_TOKEN: Boolean(process.env.FEEDBACK_GITHUB_TOKEN?.trim()),
  persistentVolume: process.argv[2] === 'sdk-feedback',
  sqliteWritable: false
}
let probe, db
try {
  const { DatabaseSync } = require('node:sqlite')
  const path = process.env.FEEDBACK_DB_PATH
  if (checks.persistentVolume && path === '/app/feedback/feedback.sqlite') {
    if (existsSync(path)) {
      accessSync(path, constants.R_OK | constants.W_OK)
      db = new DatabaseSync(path, { readOnly: true })
      db.prepare('PRAGMA schema_version').get()
      db.close()
      db = undefined
    }
    probe = mkdtempSync(join(dirname(path), '.sqlite-check-'))
    db = new DatabaseSync(join(probe, 'probe.sqlite'))
    db.exec('CREATE TABLE probe (id INTEGER); INSERT INTO probe VALUES (1)')
    checks.sqliteWritable = db.prepare('SELECT id FROM probe').get().id === 1
  }
} catch {
  checks.sqliteWritable = false
} finally {
  db?.close()
  if (probe) rmSync(probe, { recursive: true, force: true })
}
console.log(JSON.stringify(checks, null, 2))
process.exitCode = Object.values(checks).every(Boolean) ? 0 : 1
NODE
}

case "${1:-}" in
  --update) update_site; exit ;;
  --check-feedback) check_feedback; exit ;;
  '') ;;
  *) echo "Использование: bash install-server.sh [--update | --check-feedback]" >&2; exit 2 ;;
esac

for v in b24-ui_certs b24_letsencrypt b24-ui_html; do
  docker volume inspect "$v" >/dev/null 2>&1 || { echo "!! нет тома $v — это не тот сервер или прокси устроен иначе"; exit 1; }
done
docker inspect proxy >/dev/null 2>&1 || { echo "!! нет контейнера proxy"; exit 1; }

reload() { docker exec proxy nginx -t && docker exec proxy nginx -s reload; }
# Общий конфиг nginx: копия перед первой правкой; при любом сбое дальше — вернуть её. Иначе следующий
# reload чужого деплоя или продления сертификатов упадёт на нашем блоке и заденет все сайты.
CONF_BACKUP=""
edit_conf() {
  if [ -z "$CONF_BACKUP" ]; then CONF_BACKUP="$P/.backup-default.conf.$STAMP"; cp "$CONF" "$CONF_BACKUP"; fi
  cat >> "$CONF"
}
rollback() {
  if [ -n "$CONF_BACKUP" ] && ! cmp -s "$CONF" "$CONF_BACKUP"; then
    cp "$CONF_BACKUP" "$CONF"
    docker exec proxy nginx -s reload || true
    echo "!! сбой — default.conf возвращён к $CONF_BACKUP"
  fi
}
trap 'rc=$?; [ "$rc" -eq 0 ] || rollback' EXIT

echo "== 1. Настройки сайта ($DIR)"
mkdir -p "$DIR" && cd "$DIR"
curl -fsSLo docker-compose.prod.yml "$RAW"
if [ ! -f .env ]; then
  printf 'Ключ DeepSeek (Enter — без чата): '; read -rs KEY < /dev/tty; echo
  ( umask 077
    printf 'DOMAIN=%s\nASSISTANT_ENABLED=%s\nASSISTANT_RATE_PER_MINUTE=20\nASSISTANT_DAILY_LIMIT=2000\nDEEPSEEK_API_KEY=%s\n' \
      "$D" "$([ -n "$KEY" ] && echo true || echo false)" "$KEY" > .env )
fi

echo "== 2. Запуск"
docker compose -f docker-compose.prod.yml pull -q
docker compose -f docker-compose.prod.yml up -d
for _ in $(seq 1 60); do docker exec proxy wget -qO /dev/null "http://$NAME:3000/" 2>/dev/null && break; sleep 2; done
docker exec proxy wget -qO /dev/null "http://$NAME:3000/" || { echo "!! прокси не достучался до $NAME:3000 — docker logs $NAME"; exit 1; }
echo "сайт отвечает в proxy-net"

echo "== 3. Сертификат"
if ! grep -qF "server_name $D;" "$CONF"; then
  edit_conf <<EOF

# $D -> $NAME:3000
server {
    server_name $D;
    access_log /var/log/nginx/access.log vhost;
    listen 80;
    location ^~ /.well-known/acme-challenge/ {
        allow all;
        root /usr/share/nginx/html;
        try_files \$uri =404;
    }
    location / {
        return 301 https://\$host\$request_uri;
    }
}
EOF
  reload
fi
certs_ok() { docker run --rm -v b24-ui_certs:/c alpine sh -c "for e in crt key chain.pem dhparam.pem; do test -s /c/$D.\$e || exit 1; done"; }
if ! certs_ok; then
  if ! docker run --rm -v b24_letsencrypt:/le alpine test -s "/le/live/$D/fullchain.pem"; then
    LOG="$DIR/certbot.log"
    docker run --rm -v b24_letsencrypt:/etc/letsencrypt -v b24-ui_html:/usr/share/nginx/html certbot/certbot \
      certonly --webroot -w /usr/share/nginx/html -d "$D" --non-interactive --agree-tos --register-unsafely-without-email --cert-name "$D" \
      >"$LOG" 2>&1 || { cat "$LOG"; echo "!! certbot не выпустил сертификат (DNS домена смотрит на этот сервер?)"; exit 1; }
    tail -2 "$LOG"
  fi
  # dhparam: копия соседнего сайта, а если такого нет — новый (минута-другая).
  docker run --rm -v b24_letsencrypt:/le:ro -v b24-ui_certs:/certs alpine sh -c "
    cp /le/live/$D/fullchain.pem /certs/$D.crt && cp /le/live/$D/privkey.pem /certs/$D.key && cp /le/live/$D/chain.pem /certs/$D.chain.pem &&
    if [ ! -s /certs/$D.dhparam.pem ]; then
      src=\$(ls /certs/*.dhparam.pem 2>/dev/null | head -1)
      if [ -n \"\$src\" ]; then cp \"\$src\" /certs/$D.dhparam.pem; else apk add -q openssl && openssl dhparam -out /certs/$D.dhparam.pem 2048; fi
    fi"
  certs_ok || { echo "!! файлы сертификата неполные в томе b24-ui_certs"; exit 1; }
fi

# Resolver Docker DNS с коротким кэшем (общий для всех сайтов прокси). Watchtower пересоздаёт контейнеры,
# и у них меняются адреса; если два сайта обновляются вместе, старый адрес одного может достаться другому.
# С долгим кэшем прокси ещё какое-то время шлёт запросы на старый адрес — посетители видят чужой сайт
# (так было 28.11 с b24-js-sdk и b24-ui). valid=10s ограничивает это окно 10 секундами.
# Смотрит всю конфигурацию прокси (nginx -T), правит только default.conf; что не может поправить сам — сообщает.
RESOLVER_RE='^[[:space:]]*resolver[[:space:]]'
RESOLVER_OK='valid=([1-9]|10)s[[:space:]]*(;|[[:space:]])'
resolver_lines() { grep -E "$RESOLVER_RE" || true; }
resolver_bad() { resolver_lines | grep -vE "$RESOLVER_OK" || true; }
ensure_resolver() {
  local all bad_all bad_conf orig new out
  all=$(docker exec proxy nginx -T 2>/dev/null | resolver_lines) || true
  if printf '%s\n' "$all" | grep -E "$RESOLVER_RE" | grep -qv ';'; then
    echo "?? resolver записан на нескольких строках — поставьте valid=10s вручную"; return 0
  fi
  bad_all=$(printf '%s\n' "$all" | resolver_bad | grep -c . || true)
  bad_conf=$(resolver_bad < "$CONF" | grep -c . || true)
  if [ -n "$all" ] && [ "$bad_all" = 0 ]; then
    echo "resolver: valid ≤ 10s"; return 0
  fi
  if [ "$bad_all" -gt "$bad_conf" ]; then
    echo "?? resolver без valid=10s есть вне $CONF (nginx -T | grep resolver) — поправьте вручную"; return 0
  fi
  orig=$(mktemp "$P/.conf-resolver.XXXXXX"); new=$(mktemp "$P/.conf-resolver.XXXXXX")
  cp "$CONF" "$orig"
  if [ -n "$all" ]; then
    sed -E "/$RESOLVER_RE/{s/[[:space:]]+valid=[^[:space:];]+//;s/[[:space:]]*;/ valid=10s;/}" "$orig" > "$new"
  else
    { cat "$orig"; printf '\n# Docker DNS для proxy_pass с переменной; valid=10s — новый адрес пересозданного контейнера за 10 с\nresolver 127.0.0.11 valid=10s ipv6=off;\n'; } > "$new"
  fi
  # файл смонтирован в контейнер — пишем в тот же inode (cat >), а не mv/sed -i
  if ! cat "$new" > "$CONF"; then
    cat "$orig" > "$CONF"; rm -f "$orig" "$new"
    echo "?? не удалось записать $CONF — возвращён как был, продолжаю без resolver valid=10s"; return 0
  fi
  if out=$(docker exec proxy nginx -t 2>&1); then
    docker exec proxy nginx -s reload >/dev/null 2>&1 || echo "?? nginx -s reload не прошёл — перезагрузите прокси вручную"
    if [ -n "$(resolver_bad < "$CONF")" ]; then
      echo "?? после правки в $CONF остался resolver без valid=10s — проверьте вручную"
    else
      echo "resolver: $(resolver_lines < "$CONF" | head -1 | sed -E 's/^[[:space:]]+//')"
    fi
  else
    cat "$orig" > "$CONF"
    echo "?? nginx -t не прошёл с resolver valid=10s — $CONF возвращён как был, продолжаю без этой правки:"
    printf '%s\n' "$out" | tail -3
  fi
  rm -f "$orig" "$new"
}
ensure_resolver

echo "== 4. HTTPS"
if ! grep -qF "ssl_certificate /etc/nginx/certs/$D.crt;" "$CONF"; then
  edit_conf <<EOF

server {
    server_name $D;
    access_log /var/log/nginx/access.log vhost;
    listen 443 ssl;
    ssl_session_timeout 5m;
    ssl_session_cache shared:SSL:50m;
    ssl_session_tickets off;
    ssl_certificate /etc/nginx/certs/$D.crt;
    ssl_certificate_key /etc/nginx/certs/$D.key;
    ssl_dhparam /etc/nginx/certs/$D.dhparam.pem;
    add_header Strict-Transport-Security "max-age=31536000" always;
    location / {
        set \$up "$NAME:3000";
        proxy_pass http://\$up;
        proxy_buffering off;
        proxy_read_timeout 300s;
    }
}
EOF
  reload
fi
grep -qE "$RESOLVER_RE" "$CONF" || echo "!! в default.conf нет resolver — proxy_pass с переменной ответит 502"

echo "== 5. Продление сертификата"
short=${D%.bx-shef.by}
in_list() { grep -qE "^DOMAINS=\"([^\"]* )?$short( [^\"]*)?\"" "$RENEW"; }
if ! in_list; then
  cp "$RENEW" "$P/.backup-renew-certs.sh.$STAMP"
  sed -i "s/^DOMAINS=\"/DOMAINS=\"$short /" "$RENEW"
  in_list || { echo "!! не удалось добавить $short в DOMAINS в $RENEW — добавьте вручную"; exit 1; }
fi
grep '^DOMAINS=' "$RENEW"

check_public_llms
echo "== 6. Готово. Проверьте снаружи: https://$D/ , https://$D/llms.txt (200), https://$D/mcp/ (405 на GET — нормально)."
echo "   С самого сервера его внешний адрес может не открываться (curl даёт 000) — это не ошибка."
