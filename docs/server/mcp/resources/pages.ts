import { ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js'
import { queryCollection } from '@nuxt/content/server'

export default defineMcpResource({
  name: 'documentation',
  metadata: { mimeType: 'text/markdown' },
  uri: new ResourceTemplate('b24jssdk://pages/{+path}', {
    async list() {
      const pages = await queryCollection(useEvent(), 'docs')
        .where('extension', '=', 'md').order('path', 'ASC').select('path', 'title').all()
      return {
        resources: pages.map(page => ({
          uri: `b24jssdk://pages${page.path}`, name: page.title, mimeType: 'text/markdown'
        }))
      }
    }
  }),
  async handler(uri: URL) {
    const path = docPagePath(uri.pathname, '')
    if (!path || uri.href.length > 'b24jssdk://pages'.length + 300 || uri.search || uri.hash) throw new Error('Некорректный путь документации')
    const text = await $fetch<string>(`/raw${path}.md`)
    return { contents: [{ uri: uri.href, mimeType: 'text/markdown', text }] }
  }
})
