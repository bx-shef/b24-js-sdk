import { withLeadingSlash } from 'ufo'
import { stringify } from 'minimark/stringify'
import { queryCollection } from '@nuxt/content/server'
import type { Collections, PageCollectionItemBase } from '@nuxt/content'
import collections from '#content/manifest'
import { transformMDC } from '../../utils/transformMDC'
import { clearMD } from '../../utils/clearMD'
import { feedbackGuide } from '../../../shared/mcp-feedback'
import { feedbackSuffix } from '../../feedback/notice'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const baseUrl = `${config.public.canonicalUrl}${config.public.baseUrl}`

  const notFound = (reason: string) => {
    // Форк: без статуса несуществующая страница отдавалась с 200 и попадала бы в индекс как настоящая
    setResponseStatus(event, 404)
    setResponseHeader(event, 'Content-Type', 'text/markdown; charset=utf-8')
    return `---\ntitle: Страница не найдена\n---\n\n# Страница не найдена\n\n${reason} Все страницы — в [карте сайта](${config.public.baseUrl}/sitemap.md).\n`
  }

  const slug = getRouterParams(event)['slug.md']
  if (!slug?.endsWith('.md')) {
    return notFound('Такой страницы нет.')
  }

  let path = withLeadingSlash(slug.replace('.md', ''))
  if (path.endsWith('/index')) {
    path = path.substring(0, path.length - 6)
  }

  const _collections = Object.entries(collections as unknown as Record<string, { type: string }>)
    .filter(([_key, value]) => value.type === 'page')
    .map(([key]) => key) as string[]

  let page: PageCollectionItemBase | null = null
  for (const collection of _collections) {
    page = await queryCollection(event, collection as keyof Collections).path(path).first() as PageCollectionItemBase | null
    if (page) break
  }

  if (!page) {
    // Форк: путь из запроса в ответ не отражаем — обратная кавычка в нём закрывала code span и вставляла ссылку в markdown для агента
    return notFound('Такой страницы нет.')
  }

  await transformMDC(event, page as any, { escapeLinkDestinations: true })

  if (page.body.value[0]?.[0] !== 'h1') {
    page.body.value.unshift(['blockquote', {}, page.description])
    page.body.value.unshift(['h1', {}, page.title])
  }

  const canonicalUrl = `${baseUrl}${page.path}`
  const frontmatter = [
    '---',
    `title: ${JSON.stringify(page.title || '')}`,
    `description: ${JSON.stringify(page.description || '')}`,
    `canonical_url: ${JSON.stringify(canonicalUrl)}`,
    `last_updated: ${JSON.stringify(new Date().toISOString().split('T')[0])}`,
    '---',
    ''
  ].join('\n')

  setResponseHeader(event, 'Content-Type', 'text/markdown; charset=utf-8')
  setResponseHeader(event, 'Link', `<${canonicalUrl}>; rel="canonical", <${canonicalUrl}>; rel="alternate"; type="text/html"`)
  // @see docs/server/plugins/llms.ts
  const body = clearMD(stringify({ ...page.body, type: 'minimark' }, { format: 'markdown/html' }))
  const feedback = page.path === feedbackGuide ? feedbackSuffix() : ''
  return frontmatter + body + feedback + `\n\n## Карта сайта\n\nВсе страницы — в [карте сайта](${config.public.baseUrl}/sitemap.md).\n`
})
