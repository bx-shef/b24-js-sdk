import { queryCollection } from '@nuxt/content/server'
import { isDocPage } from '../../shared/documentationPages'

function xmlEscape(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const baseUrl = `${config.public.canonicalUrl}${config.public.baseUrl}`

  const pages = await queryCollection(event, 'docs')
    .select('path', 'extension')
    .order('path', 'ASC')
    .all()

  const today = new Date().toISOString().split('T')[0]
  // Форк: адрес без «/» на конце — как canonical (useCanonical.ts), ссылки меню (useNavigation.ts) и /raw.
  // Со «/» каждая страница карты сайта указывала бы canonical на другой адрес (#109).
  const urls = pages.filter(isDocPage).map(page =>
    `  <url>\n    <loc>${xmlEscape(`${baseUrl}${page.path}`)}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`
  ).join('\n')
  // Форк: главная и страница заявки — не из коллекции docs, но их тоже должен найти поисковик
  const extra = ['', '/request'].map(path =>
    `  <url>\n    <loc>${xmlEscape(`${baseUrl}${path}`)}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`
  ).join('\n')

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${extra}
${urls}
</urlset>`

  setResponseHeader(event, 'Content-Type', 'application/xml; charset=utf-8')
  return xml
})
