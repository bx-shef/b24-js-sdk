import type { H3Event } from 'h3'
import { visit } from '@nuxt/content/runtime'
import { queryCollection } from '@nuxt/content/server'
// import meta from '#nuxt-component-meta'
// @ts-expect-error - no types available
import examples from '#code-example/nitro'
// Browser-free by construction (#139). This file runs during SSR and prerender;
// it used to reach `prepareCode` through the `useB24` composable, which builds
// B24Hook / B24Frame and reads useRuntimeConfig().
import { prepareCode } from '../../app/utils/codeTransform'
import { flattenMarkers, flattenRestApiVersionChildren } from './restApiVersionBlocks'
import { stripRenderAttrs } from './stripRenderAttrs'

/**
 * @see docs/server/plugins/llms.ts
 * @see docs/server/routes/raw/[...slug].md.get.ts
 *
 * Forked from upstream `nuxt/ui`, with one deliberate divergence: `processLinks`
 * and `prepareHref` below are local additions with no upstream counterpart (they
 * rewrite links for the `/raw/*.md` mirror and map cross-project links through
 * `B24_DOCS`). Upstream has neither a `/raw` route nor a sibling-project table,
 * so a sync of this file can drop them on the floor. Recorded in
 * `.github/contributing/docs-fork.md`.
 */

type Document = {
  title: string
  body: any
}

const B24_DOCS = {
  ui: 'https://b24-ui.bx-shef.by/',
  jsSdk: 'https://b24-js-sdk.bx-shef.by/'
}

// function getComponentMeta(componentName: string) {
//   const pascalCaseName = componentName.charAt(0).toUpperCase() + componentName.slice(1)
//
//   const strategies = [
//     `B24${pascalCaseName}`,
//     `Prose${pascalCaseName}`,
//     pascalCaseName
//   ]
//
//   let componentMeta: any
//   let finalMetaComponentName: string = pascalCaseName
//
//   for (const nameToTry of strategies) {
//     finalMetaComponentName = nameToTry
//     const metaAttempt = (meta as Record<string, any>)[nameToTry]?.meta
//     if (metaAttempt) {
//       componentMeta = metaAttempt
//       break
//     }
//   }
//
//   if (!componentMeta) {
//     console.warn(`[getComponentMeta] Metadata not found for ${pascalCaseName} using strategies: B24, Prose, or no prefix. Last tried: ${finalMetaComponentName}`)
//   }
//
//   return {
//     pascalCaseName,
//     metaComponentName: finalMetaComponentName,
//     componentMeta
//   }
// }

function replaceNodeWithPre(node: any[], language: string, code: string, filename?: string) {
  node[0] = 'pre'
  node[1] = { language, code }
  if (filename) node[1].filename = filename
}

function visitAndReplace(doc: Document, type: string, handler: (node: any[]) => void) {
  visit(doc.body, (node) => {
    if (Array.isArray(node) && node[0] === type) {
      handler(node)
    }
    return true
  }, node => node)
}

const BLOCK_ELEMENTS = new Set([
  'pre', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li', 'blockquote', 'table', 'hr'
])

function collectBlockChildren(nodes: any[]): any[] {
  const result: any[] = []
  for (const child of nodes) {
    if (typeof child === 'string') {
      if (child.trim()) {
        result.push(['p', {}, child])
      }
    } else if (Array.isArray(child)) {
      if (BLOCK_ELEMENTS.has(child[0])) {
        result.push(child)
      } else {
        result.push(...collectBlockChildren(child.slice(2)))
      }
    }
  }
  return result
}

function replaceWithChildren(node: any[], newChildren: any[]) {
  const collected = collectBlockChildren(newChildren)
  node[0] = '__flatten'
  node[1] = {}
  node.length = 2
  for (const child of collected) {
    node.push(child)
  }
}

/**
 * MDC body nodes, which are tuples of `[tag, attrs, ...children]` — not DOM
 * nodes. This used to be typed as the global DOM `Node`, which type-checked
 * only because every access below is an index into an `Array.isArray` branch.
 */
type MdcNode = unknown[]

function processLinks(
  nodes: MdcNode,
  baseUrl: string
) {
  if (!Array.isArray(nodes)) return

  for (const node of nodes) {
    if (Array.isArray(node)) {
      // Only `a` survives to here. The callout tags (`tip`, `note`, …) are
      // rewritten to blockquotes further up `transformMDC`, before this runs,
      // so a branch matching `tip` never fired.
      if (node[0] === 'a' && node[1] && node[1].href) {
        node[1].href = prepareHref(node[1].href, baseUrl)
      }

      for (let i = 1; i < node.length; i++) {
        if (Array.isArray(node[i])) {
          processLinks([node[i]], baseUrl)
        }
      }
    }
  }
}

function prepareHref(
  href: string,
  baseUrl: string
): string {
  if (href.includes('/raw') || href.endsWith('.md')) {
    return href
  }

  const processUrlWithAnchor = (url: string, base: string): string => {
    const [path, anchor] = url.split('#')
    // An anchor-only href would otherwise produce `<base>raw/.md#anchor`. No
    // caller currently reaches this with an empty path — every branch below
    // requires a `/docs/` segment first — but the guard is what lets the
    // non-null assertions go away, so the code stops claiming something the
    // types do not know.
    if (!path) {
      return url
    }
    const processedPath = path.endsWith('/') ? path.slice(0, -1) + '.md' : path + '.md'
    return anchor ? `${base}raw/${processedPath}#${anchor}` : `${base}raw/${processedPath}`
  }

  if (href.startsWith(B24_DOCS.ui) && href.includes('/docs/')) {
    const path = href.replace(B24_DOCS.ui, '')
    return processUrlWithAnchor(path, B24_DOCS.ui)
  }

  if (href.startsWith(B24_DOCS.jsSdk) && href.includes('/docs/')) {
    const path = href.replace(B24_DOCS.jsSdk, '')
    return processUrlWithAnchor(path, B24_DOCS.jsSdk)
  }

  if (href.startsWith('/docs/') && !href.startsWith('http')) {
    const [path, anchor] = href.split('#')
    // `path` is non-empty here: the branch is guarded on the `/docs/` prefix.
    let newHref = path!.startsWith('/') ? path!.slice(1) : path!

    if (newHref.endsWith('/')) {
      newHref = newHref.slice(0, -1) + '.md'
    } else if (!newHref.endsWith('.md')) {
      newHref = newHref + '.md'
    }

    return anchor ? `${baseUrl}/${newHref}#${anchor}` : `${baseUrl}/${newHref}`
  }

  return href
}

export async function transformMDC(event: H3Event, doc: Document): Promise<Document> {
  // const componentName = camelCase(doc.title)

  const config = useRuntimeConfig()
  const baseUrl = `${config.public.canonicalUrl}${config.public.baseUrl}/raw`

  // visitAndReplace(doc, 'component-theme', () => {})

  // visitAndReplace(doc, 'component-code', () => {})

  // visitAndReplace(doc, 'component-props', () => {})

  // visitAndReplace(doc, 'component-slots', () => {})

  visitAndReplace(doc, 'code-example', (node) => {
    // const camelName = camelCase(node[1]['name'])
    const lang = node[1]['lang'] ?? 'ts'
    const name = node[1]['name']
    const propsName = node[1]['filename'] ?? name
    try {
      const code = prepareCode(examples[name]?.content || '')
      replaceNodeWithPre(node, lang, code, `${propsName}.${lang}`)
    } catch (error) {
      console.error(error, { name })
      replaceNodeWithPre(node, 'ts', '? visitAndReplace ?', `${name}.${lang}`)
    }
  })

  // visitAndReplace(doc, 'component-changelog', (node) => {
  //   const prefix = (node[1] as Record<string, string>)?.prefix
  //   const pascalName = componentName.charAt(0).toUpperCase() + componentName.slice(1)
  //   const kebabName = kebabCase(componentName)
  //   const componentPath = `src/runtime/components/${prefix ? `${prefix}/` : ''}${pascalName}.vue`
  //   const themePath = `src/theme/${prefix ? `${prefix}/` : ''}${kebabName}.ts`
  //
  //   node[0] = 'p'
  //   node[1] = {}
  //   node[2] = 'See commit history for '
  //   node[3] = ['a', { href: `https://github.com/nuxt/ui/commits/v4/${componentPath}` }, 'component']
  //   node[4] = ' and '
  //   node[5] = ['a', { href: `https://github.com/nuxt/ui/commits/v4/${themePath}` }, 'theme']
  //   node[6] = '.'
  //   node.length = 7
  // })

  // Transform callout components (tip, note, warning, caution, callout) to blockquotes
  const calloutTypes = ['tip', 'note', 'warning', 'caution', 'callout']
  const calloutLabels: Record<string, string> = {
    tip: 'TIP',
    note: 'NOTE',
    warning: 'WARNING',
    caution: 'CAUTION',
    callout: 'NOTE'
  }

  for (const calloutType of calloutTypes) {
    visitAndReplace(doc, calloutType, (node) => {
      const attrs = node[1] || {}
      const content = node.slice(2)
      const label = calloutLabels[calloutType]

      const blockquoteChildren: any[] = []

      let firstLine = `[!${label}]`
      if (attrs.to) {
        firstLine += `\nSee: ${attrs.to}`
      }
      blockquoteChildren.push(['p', {}, firstLine])

      blockquoteChildren.push(...collectBlockChildren(content))

      node[0] = 'blockquote'
      node[1] = {}
      node.length = 2
      for (const child of blockquoteChildren) {
        node.push(child)
      }
    })
  }

  // Transform framework-only - extract content from both slots and label them
  visitAndReplace(doc, 'framework-only', (node) => {
    const children = node.slice(2)
    const allChildren: any[] = []

    for (const child of children) {
      if (Array.isArray(child) && child[0] === 'template') {
        const slotAttr = child[1]?.['v-slot:nuxt'] !== undefined
          ? 'nuxt'
          : child[1]?.['v-slot:vue'] !== undefined ? 'vue' : null
        if (slotAttr === 'nuxt') {
          allChildren.push(['p', {}, ['strong', {}, 'Nuxt:']])
          allChildren.push(...collectBlockChildren(child.slice(2)))
        } else if (slotAttr === 'vue') {
          allChildren.push(['p', {}, ['strong', {}, 'Vue:']])
          allChildren.push(...collectBlockChildren(child.slice(2)))
        }
      }
    }

    node[0] = '__flatten'
    node[1] = {}
    node.length = 2
    for (const child of allChildren) {
      node.push(child)
    }
  })

  // Transform rest-api-version-only - label the v2 / v3 slots
  visitAndReplace(doc, 'rest-api-version-only', (node) => {
    const allChildren = flattenRestApiVersionChildren(node.slice(2), collectBlockChildren)
    node[0] = '__flatten'
    node[1] = {}
    node.length = 2
    for (const child of allChildren) {
      node.push(child)
    }
  })

  // Transform badge to inline text
  visitAndReplace(doc, 'badge', (node) => {
    const attrs = node[1] || {}
    const label = attrs.label || ''
    node[0] = 'code'
    node[1] = {}
    node[2] = label
    node.length = 3
  })

  // Transform card components to markdown sections
  visitAndReplace(doc, 'card', (node) => {
    const attrs = node[1] || {}
    const content = node.slice(2)
    const title = attrs.title || ''

    const allChildren: any[] = []
    if (title) {
      // Форк: (#238) у карточки с `to` (главные рецепты) заголовок — ссылка, иначе агенту некуда идти.
      // Адрес дальше переводит в `/raw/…md` `processLinks`.
      const heading = typeof attrs.to === 'string' && attrs.to ? ['a', { href: attrs.to }, title] : title
      allChildren.push(['p', {}, ['strong', {}, heading]])
    }
    allChildren.push(...collectBlockChildren(content))

    node[0] = '__flatten'
    node[1] = {}
    node.length = 2
    for (const child of allChildren) {
      node.push(child)
    }
  })

  // Transform accordion-item to Q&A format
  visitAndReplace(doc, 'accordion-item', (node) => {
    const attrs = node[1] || {}
    const content = node.slice(2)
    const label = attrs.label || ''

    const allChildren: any[] = []
    if (label) {
      allChildren.push(['p', {}, ['strong', {}, `Q: ${label}`]])
    }
    allChildren.push(...collectBlockChildren(content))

    node[0] = '__flatten'
    node[1] = {}
    node.length = 2
    for (const child of allChildren) {
      node.push(child)
    }
  })

  const componentsListNodes: any[] = []
  visit(doc.body, (node) => {
    if (Array.isArray(node) && node[0] === 'components-list') {
      componentsListNodes.push(node)
    }
    return true
  }, node => node)

  for (const node of componentsListNodes) {
    const category = node[1]?.category
    if (!category) continue

    const components = await queryCollection(event, 'docs')
      .where('path', 'LIKE', '/docs/components/%')
      .where('extension', '=', 'md')
      .where('index', 'IS NULL')
      .where('category', '=', category)
      .select('path', 'title')
      .all()

    const listItems = components.map((c: any) =>
      ['li', {}, ['a', { href: `${config.public.canonicalUrl}${config.public.baseUrl}/raw${c.path}.md` }, c.title]]
    )

    node[0] = 'ul'
    node[1] = {}
    node.length = 2
    for (const item of listItems) {
      node.push(item)
    }
  }

  // Форк: (#238) `::pages-list` и `::recipe-catalog` на сайте рисуют карточки страниц раздела; в Markdown они
  // уходили пустыми тегами, и агент не видел, какие страницы в разделе есть. Здесь — те же выборки, что у
  // `PagesList.vue` и `RecipeCatalog.vue`, списком ссылок «название — описание». Служебный `.navigation`
  // (настройки раздела) — не страница, в список не попадает (#235).
  const rawLink = (path: string) => `${config.public.canonicalUrl}${config.public.baseUrl}/raw${path}.md`
  const stemOrder = (stem?: string) => {
    const name = (stem ?? '').split('/').pop() ?? ''
    const num = /^(\d+)\./.exec(name)
    return [num ? Number(num[1]) : Number.MAX_SAFE_INTEGER, name] as const
  }
  const byStem = (a: { stem?: string }, b: { stem?: string }) => {
    const [na, sa] = stemOrder(a.stem)
    const [nb, sb] = stemOrder(b.stem)
    return na - nb || sa.localeCompare(sb)
  }
  const byNumber = (a: { stem?: string }, b: { stem?: string }) => stemOrder(a.stem)[0] - stemOrder(b.stem)[0]
  // Текст из frontmatter: `[` и `]` сломали бы ссылку «[название](адрес)».
  const escapeLinkText = (text: string) => text.replace(/[\\[\]]/g, '\\$&')
  // Как `cardTitle` в RecipeCatalog.vue: без «Рецепт:», с заглавной буквы.
  const recipeTitle = (title?: string) => {
    const text = (title ?? '').replace(/^(Recipe|Рецепт):\s*/, '')
    return text.charAt(0).toUpperCase() + text.slice(1)
  }
  const isPage = (path?: string) => typeof path === 'string' && !path.split('/').pop()!.startsWith('.')
  const pageItem = (page: { path: string, title?: string, description?: string, navigation?: unknown, restApiVersion?: unknown }) => {
    const nav = page.navigation as { title?: string } | boolean | undefined
    const title = (typeof nav === 'object' && nav?.title) ? nav.title : (page.title ?? page.path)
    const version = page.restApiVersion === 'rest-api-ver2' ? ' (REST API v2)' : page.restApiVersion === 'rest-api-ver3' ? ' (REST API v3)' : ''
    const item: any[] = ['li', {}, ['a', { href: rawLink(page.path) }, escapeLinkText(title + version)]]
    if (page.description) item.push(` — ${page.description}`)
    return item
  }
  const toList = (node: any[], items: any[]) => {
    node[0] = 'ul'
    node[1] = {}
    node.length = 2
    for (const item of items) node.push(item)
  }

  const pagesListNodes: any[] = []
  visit(doc.body, (node) => {
    if (Array.isArray(node) && node[0] === 'pages-list') pagesListNodes.push(node)
    return true
  }, node => node)
  for (const node of pagesListNodes) {
    const section = node[1]?.section
    const category = node[1]?.category
    if (!section || !category) continue
    const pages = await queryCollection(event, 'docs')
      .where('path', 'LIKE', `/docs/${section}/%`)
      .where('extension', '=', 'md')
      .where('category', '=', category)
      .select('path', 'stem', 'title', 'description', 'navigation', 'restApiVersion')
      .all()
    toList(node, (pages as any[]).filter(page => isPage(page.path)).sort(byStem).map(pageItem))
  }

  const recipeNodes: any[] = []
  visit(doc.body, (node) => {
    if (Array.isArray(node) && node[0] === 'recipe-catalog') recipeNodes.push(node)
    return true
  }, node => node)
  if (recipeNodes.length > 0) {
    const recipes = await queryCollection(event, 'docs')
      .where('path', 'LIKE', '/docs/examples/%')
      .select('path', 'stem', 'title', 'description', 'featured')
      .all()
    const items = (recipes as any[])
      .filter(recipe => !recipe.featured && recipe.path !== '/docs/examples' && isPage(recipe.path))
      .sort(byNumber)
      .map(recipe => pageItem({ ...recipe, title: recipeTitle(recipe.title) }))
    for (const node of recipeNodes) toList(node, items)
  }

  // Remove wrapper elements by extracting children content
  const wrapperTypes = ['card-group', 'accordion', 'steps', 'code-group', 'code-collapse', 'tabs', 'div']
  for (const wrapperType of wrapperTypes) {
    visitAndReplace(doc, wrapperType, (node) => {
      replaceWithChildren(node, node.slice(2))
    })
  }

  // Transform field to a definition format (before field-group unwrapping so attrs are intact)
  visitAndReplace(doc, 'field', (node) => {
    const attrs = node[1] || {}
    const content = node.slice(2)
    const name = attrs.name || ''
    const type = attrs.type || ''
    const required = attrs.required === 'true' || attrs[':required'] === 'true'

    const extractText = (nodes: any[]): string => {
      return nodes.map((child: any) => {
        if (typeof child === 'string') return child
        if (Array.isArray(child)) {
          const innerContent = child.slice(2)
          return extractText(innerContent)
        }
        return ''
      }).join('')
    }

    const parts: any[] = [['strong', {}, name]]
    if (type) {
      parts.push(' (', ['code', {}, type], ')')
    }
    if (required) {
      parts.push(' ', ['em', {}, 'required'])
    }
    const desc = extractText(content).trim()
    if (desc) {
      parts.push(`: ${desc}`)
    }

    node[0] = 'p'
    node[1] = {}
    node.length = 2
    for (const part of parts) {
      node.push(part)
    }
  })

  // Remove field-group / collapsible wrappers (after fields are transformed to <p>)
  const fieldWrappers = ['field-group', 'collapsible']
  for (const wrapperType of fieldWrappers) {
    visitAndReplace(doc, wrapperType, (node) => {
      replaceWithChildren(node, node.slice(2))
    })
  }

  // Transform code-preview to extract the Vue code as a code block
  visitAndReplace(doc, 'code-preview', (node) => {
    const children = node.slice(2)

    const extractVueCode = (nodes: any[]): string => {
      return nodes.map((child: any) => {
        if (typeof child === 'string') return child
        if (Array.isArray(child)) {
          const tag = child[0]
          const attrs = child[1] || {}
          const content = child.slice(2)
          // Build the opening tag
          let tagStr = `<${tag}`
          for (const [key, val] of Object.entries(attrs)) {
            if (key.startsWith(':') || key.startsWith('v-')) {
              tagStr += ` ${key}=${val}`
            } else if (typeof val === 'string') {
              tagStr += ` ${key}=${val}`
            }
          }
          const innerContent = extractVueCode(content)
          if (innerContent.trim()) {
            tagStr += `>\n${innerContent}</${tag}>`
          } else {
            tagStr += ' />'
          }
          return tagStr
        }
        return ''
      }).join('\n')
    }

    const vueCode = extractVueCode(children).trim()
    node[0] = 'pre'
    node[1] = { language: 'vue', code: `<template>\n  ${vueCode.split('\n').join('\n  ')}\n</template>` }
    node.length = 2
  })

  // Transform icons-theme and icons-theme-select to placeholder
  visitAndReplace(doc, 'icons-theme', (node) => {
    node[0] = 'p'
    node[1] = {}
    node[2] = ['em', {}, 'See the interactive theme picker on the documentation website.']
    node.length = 3
  })

  visitAndReplace(doc, 'icons-theme-select', (node) => {
    node[0] = 'p'
    node[1] = {}
    node[2] = ''
    node.length = 3
  })

  // Transform supported-languages to placeholder
  visitAndReplace(doc, 'supported-languages', (node) => {
    node[0] = 'p'
    node[1] = {}
    node[2] = ['em', {}, 'Полный список поддерживаемых языков — на сайте документации.']
    node.length = 3
  })

  // Transform b24-button to markdown link
  visitAndReplace(doc, 'b24-button', (node) => {
    const attrs = node[1] || {}
    const label = attrs.label || ''
    const to = attrs.to || ''
    if (to) {
      node[0] = 'p'
      node[1] = {}
      node[2] = ['a', { href: to }, label]
      node.length = 3
    } else {
      node[0] = 'p'
      node[1] = {}
      node[2] = label
      node.length = 3
    }
  })

  for (const child of (Array.isArray(doc.body) ? doc.body : doc.body?.value ?? [])) stripRenderAttrs(child)
  processLinks(doc.body.value, baseUrl)

  // Flatten __flatten markers by splicing their children into parents
  if (Array.isArray(doc.body)) {
    flattenMarkers(doc.body)
  } else if (doc.body?.value && Array.isArray(doc.body.value)) {
    flattenMarkers(doc.body.value, 0)
  }

  return doc
}
