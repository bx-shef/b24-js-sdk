import { queryCollection } from '@nuxt/content/server'
import { withoutTrailingSlash } from 'ufo'

export default defineMcpTool({
  title: 'Список страниц документации',
  description: 'Все страницы документации JS SDK: путь, заголовок и описание',
  outputSchema: knowledgeOutput,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  },
  cache: '1h',
  async handler() {
    const event = useEvent()

    // Форк: (#235) `.navigation.yml` раздела — настройки меню, не страница; в списке он был «страницей» без текста.
    const pages = (await queryCollection(event, 'docs').all())
      .filter(page => !(page.path.split('/').pop() ?? '').startsWith('.'))

    const config = useRuntimeConfig()

    return withMeta(config.public.version, pages.map(page => ({
      title: page.title,
      description: page.description,
      path: `${config.public.baseUrl}${withoutTrailingSlash(page.path)}`,
      url: `${config.public.canonicalUrl}${config.public.baseUrl}${withoutTrailingSlash(page.path)}`
    })))
  }
})
