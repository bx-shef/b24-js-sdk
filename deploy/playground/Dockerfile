# Песочница Nuxt (playgrounds/nuxt) — для живых проверок во встройке портала: /pull-lab (#115) и др.
# Ключей и секретов нет: песочница авторизуется через фрейм портала. Запуск на сервере — deploy/playground/run.sh.
FROM node:22-bookworm-slim AS build
WORKDIR /src
RUN corepack enable && corepack prepare pnpm@12.10.0 --activate
ENV NUXT_TELEMETRY_DISABLED=1
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm run package-jssdk:prepare \
 && pnpm run package-jssdk-nuxt:prepare \
 && pnpm --dir playgrounds/nuxt exec nuxt build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 NUXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /src/playgrounds/nuxt/.output ./
EXPOSE 3000
LABEL org.opencontainers.image.source=https://github.com/bx-shef/b24-js-sdk
USER node
CMD ["node", "server/index.mjs"]
