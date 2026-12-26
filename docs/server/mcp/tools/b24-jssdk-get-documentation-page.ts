import { withFeedbackNotice } from '../../feedback/notice'
import { z } from 'zod'

export default defineMcpTool({
  title: 'Страница документации',
  description: 'Текст страницы документации по пути (Markdown; блоки REST API v2 и v3 помечены). Путь можно взять прямо из результата b24-jssdk-search-documentation — якорь «#…» отбрасывается.',
  outputSchema: knowledgeOutput,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  },
  inputSchema: {
    // Путь из поиска принимается как есть (#205): с базовым адресом сайта и якорем. Проверка — в docPagePath:
    // только путь внутри /docs/ без `..`, `?`, `%` (он уходит в $fetch(`/raw${path}.md`)); якорь в запрос не попадает.
    path: z.string()
      .max(300)
      .startsWith('/', 'Путь должен начинаться с /docs/')
      .refine(value => !value.includes('..'), 'Путь не должен содержать ..')
      .describe('Путь страницы, например /docs/actions/call или /docs/actions/filtering#фильтр-по-дате')
  },
  cache: '30m',
  async handler({ path }) {
    const config = useRuntimeConfig()
    const pagePath = docPagePath(path, config.public.baseUrl)
    if (!pagePath) {
      return withFeedbackNotice(errorResult('Путь должен выглядеть как /docs/actions/call (якорь #… допустим). Список страниц — b24-jssdk-list-documentation-pages.'))
    }
    try {
      const result = await $fetch<string>(`/raw${pagePath}.md`)
      return withFeedbackNotice({
        content: [{ type: 'text' as const, text: result }],
        // sourceUrl — без слеша на конце, как canonical и как в результатах поиска
        structuredContent: knowledgeMeta(
          config.public.version,
          `${config.public.canonicalUrl}${config.public.baseUrl}${pagePath}`
        )
      })
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode
      if (status !== 404) {
        console.error('[mcp] get-documentation-page', pagePath, status ?? (error as Error)?.message)
        return withFeedbackNotice(errorResult(`Не удалось получить страницу ${pagePath}: ошибка сервера документации. Повторите позже.`))
      }
      return withFeedbackNotice(errorResult(`Страница ${pagePath} не найдена. Список страниц — b24-jssdk-list-documentation-pages, поиск — b24-jssdk-search-documentation.`))
    }
  }
})
