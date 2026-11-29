import { z } from 'zod'
import { queryCollectionSearchSections } from '@nuxt/content/server'
import { rankSections } from '../../utils/searchDocs'

export default defineMcpTool({
  title: 'Поиск по документации',
  description: 'Ранжированный поиск по разделам документации, рецептам и справочнику API: русская задача («загрузить файл на Диск») или точное имя (callList, crm.item.list, B24Hook). Возвращает лучшие разделы с коротким фрагментом, адресом и версией SDK; полный текст — b24-jssdk-get-documentation-page.',
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  },
  inputSchema: {
    query: z.string().trim().min(2).max(200).describe('Задача или имя метода: «пакетный запрос», «fetchList», «crm.item.add»'),
    limit: z.number().int().min(1).max(20).optional().describe('Сколько разделов вернуть (по умолчанию 8)')
  },
  cache: '30m',
  async handler({ query, limit }) {
    const event = useEvent()
    const config = useRuntimeConfig()

    const sections = await queryCollectionSearchSections(event, 'docs', { extraFields: ['restApiVersion'] })
    const hits = rankSections(sections as any, query, limit ?? 8)

    return jsonResult({
      product: '@bxshefby/b24jssdk',
      version: config.public.version,
      results: hits.map(hit => ({
        ...hit,
        path: `${config.public.baseUrl}${hit.path}`,
        url: `${config.public.canonicalUrl}${config.public.baseUrl}${hit.path}`
      })),
      total: hits.length
    })
  }
})
