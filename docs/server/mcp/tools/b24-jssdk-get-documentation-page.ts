import { z } from 'zod'
import { withoutTrailingSlash } from 'ufo'

export default defineMcpTool({
  title: 'Страница документации',
  description: 'Текст страницы документации по пути (Markdown; блоки REST API v2 и v3 помечены). Путь можно взять прямо из результата b24-jssdk-search-documentation — якорь «#…» отбрасывается.',
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  },
  inputSchema: {
    /** @memo only paths under `/docs/`; the site base URL is not accepted */
    path: z.string()
      // Только путь внутри /docs/ и необязательный якорь: без `..`, `?`, `%` (путь уходит в $fetch(`/raw${path}.md`)).
      // Якорь разрешён, потому что его возвращает поиск (#205); в запрос он не попадает.
      .regex(/^\/docs\/[\w/.-]+(#[^?%\s]*)?$/, 'Путь должен выглядеть как /docs/actions/call (якорь #… допустим)')
      .refine(value => !value.includes('..'), 'Путь не должен содержать ..')
      .describe('Путь страницы, например /docs/actions/call или /docs/actions/filtering#фильтр-по-дате')
  },
  cache: '30m',
  async handler({ path }) {
    const config = useRuntimeConfig()
    const pagePath = withoutTrailingSlash(path.split('#')[0]!)
    try {
      const result = await $fetch<string>(`/raw${pagePath}.md`)
      return {
        content: [{ type: 'text' as const, text: result }],
        // sourceUrl — без слеша на конце, как canonical и как в результатах поиска
        structuredContent: knowledgeMeta(
          config.public.version,
          `${config.public.canonicalUrl}${config.public.baseUrl}${pagePath}`
        )
      }
    } catch {
      return errorResult(`Страница ${pagePath} не найдена. Список страниц — b24-jssdk-list-documentation-pages, поиск — b24-jssdk-search-documentation.`)
    }
  }
})
