import { docsPathWithoutTrailingSlash } from '../utils/trailing-slash'

// Ключи routeRules с redirect (nuxt.config): у них своё правило, слеш оставляем.
const REDIRECT_KEYS = [
  '/docs/',
  '/docs/getting-started/migration/',
  '/docs/getting-started/installation/',
  '/docs/getting-started/ai/'
]

/** `/docs/…/` → `/docs/…` (301 на сервере, replace в браузере): текущий пункт меню подсвечивается и по ссылкам из текста. */
export default defineNuxtRouteMiddleware((to) => {
  const path = docsPathWithoutTrailingSlash(to.path, REDIRECT_KEYS)
  if (!path) return
  return navigateTo({ path, query: to.query, hash: to.hash }, { redirectCode: 301, replace: true })
})
