/**
 * Content Security Policy for the documentation site (#399).
 *
 * **The reasoning lives in
 * [`.github/contributing/docs-csp.md`](../../../.github/contributing/docs-csp.md)
 * — read it before changing anything here.** It covers why this is a `<meta>`
 * tag rather than a header, why it is emitted from a Nitro plugin rather than
 * `app.head.meta`, what each relaxation below is required by, and how to verify
 * a change. Deliberately not repeated here: two copies of an argument drift.
 *
 * What matters while editing *this* file:
 *
 *   - the tag must be **first** in `<head>` — a `<meta>` policy governs only what
 *     the parser reaches after it, so `unshift` is load-bearing;
 *   - it must appear exactly **once** — two policies are both enforced and a
 *     resource must satisfy the intersection;
 *   - `scripts/check-docs-csp-present.mjs` fails CI if either stops being true.
 */
const CONTENT_SECURITY_POLICY = [
  `default-src 'self'`,
  // 'unsafe-inline' — Nuxt's per-page inline hydration payload; hashes would
  // differ per page and one static tag cannot carry 151 sets of them.
  // 'wasm-unsafe-eval' — @nuxt/content's search is SQLite compiled to Wasm.
  // https://mc.yandex.ru и .com — Яндекс Метрика (домен выбирает tag.js по стране) (tag.js, отправка хитов, пиксель); грузится только
  // после согласия на аналитику (cookie-consent.js) и только при заданном номере счётчика.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://mc.yandex.ru https://mc.yandex.com`,
  // 'unsafe-inline' — Nuxt inlines critical CSS.
  `style-src 'self' 'unsafe-inline'`,
  // data: — строковые иконки bx24 (@nuxt/icon) рисуются CSS-маской из data:-SVG; без него иконки пустые (#150).
  `img-src 'self' data: https://mc.yandex.ru https://mc.yandex.com`,
  `font-src 'self'`,
  `connect-src 'self' https://mc.yandex.ru https://mc.yandex.com`,
  // Stated rather than left to fall back to `script-src`, which would drag
  // 'unsafe-inline' along with it. Both workers the site starts — @nuxt/content's
  // SQLite worker and the prettier formatting worker — are same-origin.
  `worker-src 'self'`,
  `object-src 'none'`,
  `base-uri 'self'`,
  `form-action 'none'`,
  // 'self' — страница /request встраивает форму заявки iframe-ом того же источника
  // (public/b24-form.html). mc.yandex.ru и .com — служебный iframe Яндекс Метрики (синхронизация
  // счётчика); грузится только после согласия на аналитику. Остальные источники во фреймах закрыты.
  `frame-src 'self' https://mc.yandex.ru https://mc.yandex.com`,
  `manifest-src 'self'`
].join('; ')

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('render:html', (html) => {
    html.head.unshift(`<meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}">`)
  })
})
