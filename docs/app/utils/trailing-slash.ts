/**
 * Адрес страницы документации без слеша на конце — или `null`, если менять нечего.
 *
 * Левое меню (`B24ContentNavigation`, пункты с `exact`) и все ссылки навигации построены без слеша
 * (`autoSubfolderIndex: false`, nuxt.config). Ссылки в тексте документации — со слешем
 * (`/docs/actions/errors/`), и на такой странице меню не подсвечивало текущий пункт: vue-router
 * разбирает хвостовой слеш в параметр `[...slug]` и `isExactActive` не совпадает.
 * Пути из `routeRules` с `redirect` не трогаем: их ключи записаны со слешем, и без него правило не сработает.
 */
export function docsPathWithoutTrailingSlash(path: string, redirectKeys: readonly string[] = []): string | null {
  if (!path.startsWith('/docs/') || !path.endsWith('/')) return null
  if (redirectKeys.includes(path)) return null
  const next = path.replace(/\/+$/, '')
  return next === path ? null : next
}
