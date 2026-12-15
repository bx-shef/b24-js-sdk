import { ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js'
import { queryCollection } from '@nuxt/content/server'
import { isDocPage } from '../../../shared/documentationPages'

export default defineMcpResource({
  name: 'documentation',
  metadata: { mimeType: 'text/markdown' },
  uri: new ResourceTemplate('b24jssdk://pages/{+path}', {
    async list() {
      const pages = await queryCollection(useEvent(), 'docs')
        .order('path', 'ASC').select('path', 'extension', 'title').all()
      return {
        resources: pages.filter(isDocPage).map(page => ({
          uri: `b24jssdk://pages${page.path}`, name: page.path, title: page.title, mimeType: 'text/markdown'
        }))
      }
    }
  }),
  async handler(uri: URL) {
    const path = docPagePath(uri.pathname, '')
    if (!path || uri.pathname.length > 300 || uri.search || uri.hash) throw new Error('Некорректный путь документации')
    const page = await queryCollection(useEvent(), 'docs').path(path).select('path', 'extension').first()
    if (!page || !isDocPage(page)) throw new Error('Страница документации не найдена')

    const text = await $fetch<string>(`/raw${page.path}.md`)
    return { contents: [{ uri: uri.href, mimeType: 'text/markdown', text }] }
  }
})
