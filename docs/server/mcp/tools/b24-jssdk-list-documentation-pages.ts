import { withFeedbackNotice } from '../../feedback/notice'
import { queryCollection } from '@nuxt/content/server'
import { withoutTrailingSlash } from 'ufo'
import { isDocPage } from '../../../shared/documentationPages'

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

    const pages = await queryCollection(event, 'docs').select('path', 'extension', 'title', 'description').all()

    const config = useRuntimeConfig()

    return withFeedbackNotice(withMeta(config.public.version, pages.filter(isDocPage).map(page => ({
      title: page.title,
      description: page.description,
      path: `${config.public.baseUrl}${withoutTrailingSlash(page.path)}`,
      url: `${config.public.canonicalUrl}${config.public.baseUrl}${withoutTrailingSlash(page.path)}`
    }))))
  }
})
