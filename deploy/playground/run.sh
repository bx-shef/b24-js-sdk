#!/usr/bin/env bash
# Песочница SDK на время живой проверки (#115): контейнер песочницы + временный https-адрес Cloudflare
# (trycloudflare.com, без учётной записи, DNS и сертификатов). Общий прокси сервера не трогается.
#   bash run.sh start   — запустить и показать адрес для обработчика приложения на портале
#   bash run.sh stop    — остановить и убрать всё
set -euo pipefail
NET=b24-playground-net
APP=b24-playground
TUN=b24-playground-tunnel
IMAGE=ghcr.io/bx-shef/b24-js-sdk-playground:latest
# cloudflared закреплён по digest (тег 2026.11.2), а не по движущемуся тегу
TUNNEL_IMAGE=cloudflare/cloudflared:2026.11.2@sha256:55c7e3e8d89d5e8d20b75a82f3602cbf98e06db406e73e282073cfdc5a9a3af6
LIMITS=(--cap-drop ALL --security-opt no-new-privileges:true --memory 512m --cpus 1 --pids-limit 128)

case "${1:-}" in
  start)
    docker network inspect "$NET" >/dev/null 2>&1 || docker network create "$NET" >/dev/null
    if ! docker pull -q "$IMAGE" >/dev/null; then
      echo "Не удалось скачать $IMAGE: нужен вход в ghcr.io (docker login ghcr.io) или публичный пакет."
      exit 1
    fi
    docker rm -f "$APP" "$TUN" >/dev/null 2>&1 || true
    docker run -d --name "$APP" --network "$NET" --read-only --tmpfs /tmp "${LIMITS[@]}" "$IMAGE" >/dev/null
    docker run -d --name "$TUN" --network "$NET" "${LIMITS[@]}" \
      "$TUNNEL_IMAGE" tunnel --no-autoupdate --url "http://$APP:3000" >/dev/null
    url=""
    for _ in $(seq 1 30); do
      url=$(docker logs "$TUN" 2>&1 | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | grep -v '://api\.' | tail -1 || true)
      [ -n "$url" ] && break
      sleep 2
    done
    if [ -z "$url" ]; then echo "Адрес туннеля не появился. Журнал: docker logs $TUN"; exit 1; fi
    echo
    echo "Обработчик приложения на портале:"
    echo "  $url/pull-lab"
    echo
    echo "Когда закончите: bash run.sh stop"
    ;;
  stop)
    docker rm -f "$APP" "$TUN" >/dev/null 2>&1 || true
    docker network rm "$NET" >/dev/null 2>&1 || true
    echo "Песочница остановлена."
    ;;
  *)
    echo "Использование: bash run.sh start | stop"; exit 2 ;;
esac
