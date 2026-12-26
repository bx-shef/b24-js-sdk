import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createResolver } from '@nuxt/kit'
import githubLight from '@shikijs/themes/github-light-high-contrast'
import pkg from '../package.json'
import { withoutTrailingSlash } from 'ufo'
import { rolldownFileUrl } from './build/rolldown-file-url'
import { buildSkillsIndex } from './build/skills-index'
import { feedbackGuide } from './shared/mcp-feedback'

const { resolve } = createResolver(import.meta.url)

// Prerender list is derived from the filesystem (#96) so a new page can't be
// forgotten and silently 404 on the /raw/<page>.md path (crawlLinks only finds
// HTML). Each content page becomes one route, slugged the way Nuxt Content builds
// the URL: strip the `NN.` nav-order prefix from every path segment, and map a
// directory's `index` file to the directory route. The list was hand-maintained
// before and drifted twice (#95, #165).
function buildDocsPages(): string[] {
  const root = resolve('content/docs')
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        return walk(full)
      }
      return entry.name.endsWith('.md') ? [full] : []
    })
  return walk(root)
    .map((file) => {
      const segments = file
        .slice(root.length + 1)
        .replace(/\.md$/, '')
        .split(/[/\\]/)
        .map(segment => segment.replace(/^\d+\./, ''))
      if (segments.at(-1) === 'index') {
        segments.pop()
      }
      const path = segments.length > 0 ? `${segments.join('/')}/` : ''
      return `/docs/${path}`
    })
    .sort()
}

const pages = buildDocsPages()

/**
 * @memo need add for iframe examples
 */
const pagesFrameExamples: string[] = [
  // '/examples/sidebar-layout-example/',
]

const pagesService = [
  '/404.html',
  '/sitemap.xml',
  '/sitemap.md',
  '/.well-known/skills/index.json'
]

const extraAllowedHosts = (process?.env.NUXT_ALLOWED_HOSTS?.split(',').map((s: string) => s.trim()).filter(Boolean)) ?? []

const prodUrl = process?.env.NUXT_PUBLIC_SITE_URL ?? ''
const baseUrl = process?.env.NUXT_PUBLIC_BASE_URL ?? ''
const canonicalUrl = process?.env.NUXT_PUBLIC_CANONICAL_URL ?? ''
const gitUrl = process?.env.NUXT_PUBLIC_GIT_URL ?? ''
// Вложенные плашки B24 UI затемняют светлый фон. Используем более тёмные
// оттенки для операторов, типов, функций и комментариев на этом фоне.
const lightCodeTheme = {
  ...githubLight,
  name: 'sdk-light',
  settings: githubLight.tokenColors ?? [],
  colorReplacements: {
    '#a0111f': '#700c17',
    '#702c00': '#522000',
    '#622cbc': '#462087',
    '#66707b': '#343a40',
    '#4b535d': '#343a40',
    '#023b95': '#022d70'
  }
}
const highlightTheme = {
  default: lightCodeTheme,
  dark: 'github-dark-high-contrast'
}

export default defineNuxtConfig({
  modules: [
    // '@bxshefby/b24jssdk-nuxt',
    '../packages/jssdk-nuxt/src/module',
    '@bxshefby/b24ui-nuxt',
    './modules/bx-assistant',
    '@nuxt/content',
    // '@nuxt/image',
    '@nuxt/a11y',
    '@nuxtjs/mcp-toolkit',
    // 'nuxt-component-meta',
    'nuxt-llms',
    // @memo off this
    'nuxt-og-image',
    'motion-v/nuxt',
    'nuxt-schema-org'
  ],

  ssr: true,

  devtools: {
    enabled: false
  },

  app: {
    baseURL: `${baseUrl}/`,
    buildAssetsDir: '/_nuxt/',
    head: {
      link: [
        { rel: 'icon', type: 'image/x-icon', href: `${baseUrl}/favicon.ico?v=2` },
        // Значок для экрана «Домой» на телефоне (#241); файл 180×180 уже лежал в public, но страница на него не ссылалась.
        { rel: 'apple-touch-icon', href: `${baseUrl}/apple-touch-icon.png` },
        { rel: 'manifest', href: `${baseUrl}/site.webmanifest` }
      ],
      // Тема без мигания (#70). Класс темы на <html> ставит только этот скрипт, до отрисовки: выбор посетителя
      // (`vueuse-color-scheme`, useColorMode b24ui), иначе тема системы (prefers-color-scheme, #204). Сохранённый прежний `edge-dark` переводится
      // в `dark`: у него окна поиска и чата светлые; неизвестное значение — тоже в `dark`. Класс — только из белого списка. Класс в htmlAttrs не задаём: при
      // гидратации его возвращала разметка сервера, и у светлой темы на <html> оказывались `edge-light edge-dark`.
      // Соответствие режимов классам — как в app.config.ts: light → edge-light.
      script: [
        {
          tagPosition: 'head',
          innerHTML: `(function(){var c='dark',k='vueuse-color-scheme',m={light:'edge-light','edge-light':'edge-light',dark:'dark'};try{var v=localStorage.getItem(k);if(v==='edge-dark'){v='dark';localStorage.setItem(k,v)}var s=(!v||v==='auto')?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):v;if(s&&Object.prototype.hasOwnProperty.call(m,s))c=m[s];else if(v&&v!=='auto')localStorage.setItem(k,'dark')}catch(e){}document.documentElement.classList.add(c)})()`
        }
      ]
    },
    rootAttrs: { 'data-vaul-drawer-wrapper': '' }
  },

  css: ['~/assets/css/main.css'],

  site: {
    name: 'JS SDK для Битрикс24'
  },

  content: {
    build: {
      markdown: {
        highlight: {
          langs: ['bash', 'ts', 'typescript', 'diff', 'vue', 'tsx', 'jsx', 'json', 'yml', 'css', 'mdc', 'blade', 'edge'],
          theme: highlightTheme
        }
      }
    }
  },

  mdc: {
    highlight: {
      theme: { ...highlightTheme, default: lightCodeTheme.name },
      themes: [lightCodeTheme],
      noApiRoute: false
    }
  },

  /**
   * @memo this will be overwritten from .env or Docker_*
   * @see https://nuxt.com/docs/guide/going-further/runtime-config#example
   */
  runtimeConfig: {
    hasLlmsResource: Boolean(prodUrl + baseUrl),
    public: {
      // @deprecated
      // useAI: false,
      version: pkg.version,
      siteUrl: prodUrl,
      baseUrl,
      canonicalUrl,
      gitUrl,
      // Номер счётчика Яндекс Метрики (NUXT_PUBLIC_YANDEX_METRIKA_ID при запуске). Пусто — Метрики нет.
      // Читается при сборке: номер вшивается в .output (образ — deploy/Dockerfile). NUXT_PUBLIC_YANDEX_METRIKA_ID
      // при запуске по-прежнему заменяет его.
      yandexMetrikaId: process?.env.NUXT_PUBLIC_YANDEX_METRIKA_ID ?? '',
      // Коммит, из которого собран образ (CI передаёт github.sha, deploy/Dockerfile). В подвале — «сборка <sha>»
      // ссылкой на коммит: видно, какая версия сейчас на сервере. Читается при сборке, как номер Метрики.
      commitSha: process?.env.NUXT_PUBLIC_COMMIT_SHA ?? ''
    }
  },

  // @todo add more redirects
  routeRules: {
    // Agent discovery Link headers on the homepage (RFC 8288, RFC 9727)
    '/': {
      headers: {
        Link: [
          '</sitemap.xml>; rel="sitemap"; type="application/xml"',
          '</sitemap.md>; rel="describedby"; type="text/markdown"',
          '</.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"',
          '</docs>; rel="service-doc"; type="text/html"',
          '</llms.txt>; rel="describedby"; type="text/plain"',
          '</llms-full.txt>; rel="describedby"; type="text/plain"',
          '</>; rel="alternate"; type="text/markdown"'
        ].join(', '),
        Vary: 'Accept, User-Agent'
      }
    },
    // @memo But at GitHub Pages we use /raw
    '/docs/**': { headers: { Vary: 'Accept, User-Agent' } },
    // Our markdown rewrites (see `modules/md-rewrite.ts`) internally route
    // `/` and `/docs/**` to `/raw/**`, so the `Vary` rules above no longer
    // match the rewritten path. This rule re-applies it on the actual
    // served response.
    '/raw/**': { headers: { Vary: 'Accept, User-Agent' } },
    // The server guide reflects the runtime setting. Static documentation keeps its normal Markdown export.
    ...(process.env.NUXT_MCP_ENABLED === 'true'
      ? {
          [`/raw${feedbackGuide}.md`]: { prerender: false, headers: { 'Cache-Control': 'no-store' } }
        }
      : {}),
    // security headers for API endpoints
    '/api/**': {
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Cache-Control': 'no-store'
      }
    },
    // redirects - default root pages
    '/docs/': { redirect: '/docs/getting-started', prerender: false },
    '/docs/getting-started/migration/': { redirect: '/docs/getting-started/migration/v1', prerender: false },
    '/docs/getting-started/installation/': { redirect: '/docs/getting-started/installation/vue', prerender: false },
    '/docs/getting-started/ai/': { redirect: '/docs/getting-started/ai/llms-txt', prerender: false }
  },

  experimental: {
    defaults: {
      nuxtLink: {
        // Prefetch по видимости тянул payload всех ссылок меню на экране. Подгружаем по наведению или касанию (b24-ui #164).
        prefetchOn: { visibility: false, interaction: true }
      }
    }
  },

  compatibilityDate: '2026-01-14',

  nitro: {
    // Индекс навыков для /.well-known/skills/index.json (#205): собирается при сборке из skills/*/SKILL.md
    // Каталог с точкой в начале имени файловая маршрутизация Nitro пропускает — маршрут задан явно
    handlers: [
      { route: '/.well-known/skills/index.json', method: 'get', handler: resolve('./server/handlers/skills-index.ts') }
    ],
    virtual: {
      '#skills-index': `export default ${JSON.stringify(buildSkillsIndex(resolve('../skills')))}`
    },
    // MCP tools (docs/server/mcp/tools/*) call useEvent() to query content: without
    // the request async context they fail with "Nitro request context is not
    // available" on the Node server (deploy/Dockerfile). Static generate never ran them.
    experimental: {
      asyncContext: true
    },
    // `publicAssets` copies the skills tree verbatim, so anything sitting in it
    // gets deployed. `skills/b24jssdk-recipes` is its own npm package (#65) and
    // its `node_modules` is ~130 MB of dependency trees — publish the recipes,
    // not the machinery that installs them.
    //
    // This has to go on `nitro.ignore`, not on the publicAssets entry:
    // `PublicAssetDir` accepts only `dir` / `baseURL` / `maxAge` / `fallthrough`,
    // so an `ignore` key there is silently dropped (it type-checks, because
    // NitroConfig carries an index signature). Nitro turns each `ignore` entry
    // into a negated globby pattern in `getIncludePatterns`, and leaves patterns
    // starting with `*` unrewritten — which is why this one is written that way.
    ignore: ['**/node_modules/**'],
    // Форк: в серверную сборку трассировщик кладёт minimark 0.2.0 (зависимость
    // @nuxt/content), а наш /raw/*.md импортирует `minimark/stringify` из 1.0.0 —
    // такого файла в 0.2.0 нет, и всякий непререндеренный /raw/… отвечал 500.
    // Вшиваем minimark (и его entities — та же история версий) в бандл, чтобы версии были наши.
    externals: {
      inline: ['minimark', 'entities']
    },
    publicAssets: [{
      dir: resolve('../skills'),
      baseURL: '/.well-known/skills',
      maxAge: 60 * 60 * 24,
      // Иначе отсутствующий файл под этим адресом — сразу 404, и до /.well-known/skills/index.json дело не доходит
      fallthrough: true
    }],
    prerender: {
      routes: [
        ...pages.map((page: string) => `${withoutTrailingSlash(`/raw${page}`)}.md`),
        ...pagesFrameExamples,
        ...pagesService
      ],
      crawlLinks: true,
      // false = flat files (foo.html, not foo/index.html); GitHub Pages serves
      // these at /foo (no trailing slash). All navigation links must use
      // withoutTrailingSlash — do NOT change to true without updating useNavigation.ts.
      autoSubfolderIndex: false
    },
    // Прод отдавал страницы без сжатия (проверено 02.12: нет Content-Encoding): HTML страницы Batch — около 1 МБ.
    // Nitro кладёт рядом .br и .gz и отдаёт их по Accept-Encoding, не завися от общего прокси (как b24-ui #164).
    compressPublicAssets: { gzip: true, brotli: true }
  },

  vite: {
    // Fork: Vite 8 leaves ROLLDOWN_FILE_URL placeholders in client chunks — client navigation 404 (build/rolldown-file-url.ts)
    plugins: [rolldownFileUrl()],
    worker: {
      // Part of a deliberate divergence from upstream `nuxt/ui`, which loads
      // prettier from a CDN and needs none of this — see
      // `.github/contributing/docs-fork.md` before removing it.
      //
      // Vite builds a worker as an IIFE by default, and an IIFE cannot be code
      // split — so every dynamic `import()` inside the worker is inlined into
      // it. That put all of prettier into the worker script itself (#399).
      // As an ES module the parsers stay a separate chunk, fetched on the first
      // format rather than with the worker.
      //
      // The cost, stated here because it is a trade and not a detail: this
      // emits `new Worker(url, { type: 'module' })`, which needs Chrome/Edge
      // 80+, Safari 15+ and Firefox 114+. The IIFE it replaces worked
      // everywhere. The failure is contained — `app/plugins/prettier.ts` builds
      // the worker lazily, so on an older browser in-page code formatting
      // simply does not happen and nothing else is affected. The repository
      // states no browserslist target, so this is the decision rather than a
      // violation of one.
      format: 'es',
      // Same rolldown placeholder fix inside worker bundles (sqlite3-worker1).
      plugins: () => [rolldownFileUrl()]
    },
    server: {
      // Fix: "Blocked request. This host is not allowed" when using tunnels like ngrok
      allowedHosts: [...extraAllowedHosts]
    },
    optimizeDeps: {
      // Vite pre-bundles these on dev start. Keep the list deduped and
      // alphabetically sorted — duplicates here cost cold-start time and
      // make diff review harder.
      include: [
        '@ai-sdk/vue',
        '@comark/vue',
        '@comark/vue/plugins/highlight',
        '@vueuse/core',
        'ai',
        'axios',
        'luxon',
        'prettier',
        'qs-esm',
        'tailwindcss/colors'
      ]
    }
  },

  // @memo not use this
  // image: {
  //   format: ['webp', 'jpeg', 'jpg', 'png', 'svg'],
  //   provider: 'ipx'
  // },

  llms: {
    domain: `${prodUrl}${baseUrl}`,
    title: 'bx-shef JS SDK',
    // Тот же текст, что в description главной (content/index.yml): индекс для AI — по-русски, как сайт
    description: 'Бесплатный TypeScript SDK для REST API Битрикс24. Быстрый старт с вебхуком, фреймом и OAuth. Миграция с официального SDK на @bxshefby/b24jssdk.',
    // Disable content module's built-in raw markdown route - we use our own custom handler
    // in server/routes/raw/[...slug].md.get.ts that applies MDC transformations
    contentRawMarkdown: false,
    full: {
      title: 'bx-shef JS SDK — полная документация',
      description: 'Полная документация JS SDK для Битрикс24: все страницы сайта в Markdown (синтаксис MDC).'
    },
    sections: [
      {
        title: 'Установка (Nuxt, Vue, React, Node.js, UMD)',
        contentCollection: 'docs',
        contentFilters: [
          { field: 'path', operator: 'LIKE', value: '/docs/getting-started/installation/%' }
        ]
      },
      {
        title: 'Начало работы — обзор',
        contentCollection: 'docs',
        contentFilters: [
          { field: 'path', operator: '=', value: '/docs/getting-started' }
        ]
      },
      {
        title: 'Действия — обзор',
        contentCollection: 'docs',
        contentFilters: [
          { field: 'path', operator: '=', value: '/docs/actions' }
        ]
      },
      {
        title: 'Точки входа — обзор',
        contentCollection: 'docs',
        contentFilters: [
          { field: 'path', operator: '=', value: '/docs/entry-points' }
        ]
      },
      {
        title: 'Инструменты — обзор',
        contentCollection: 'docs',
        contentFilters: [
          { field: 'path', operator: '=', value: '/docs/tools' }
        ]
      },
      {
        title: 'Справочник API — обзор',
        contentCollection: 'docs',
        contentFilters: [
          { field: 'path', operator: '=', value: '/docs/api-reference' }
        ]
      },
      {
        // Обзор рецептов (#238): страница-каталог `/docs/examples` в llms.txt не попадала — ни один раздел её не выбирал
        title: 'Рецепты — обзор',
        contentCollection: 'docs',
        contentFilters: [
          { field: 'path', operator: '=', value: '/docs/examples' }
        ]
      },
      {
        title: 'Начало работы',
        contentCollection: 'docs',
        contentFilters: [
          { field: 'path', operator: 'LIKE', value: '/docs/getting-started/%' },
          { field: 'path', operator: 'NOT LIKE', value: '/docs/getting-started/installation/%' }
        ]
      },
      {
        title: 'Действия',
        contentCollection: 'docs',
        contentFilters: [
          { field: 'path', operator: 'LIKE', value: '/docs/actions/%' }
        ]
      },
      {
        title: 'Точки входа',
        contentCollection: 'docs',
        contentFilters: [
          { field: 'path', operator: 'LIKE', value: '/docs/entry-points/%' }
        ]
      },
      {
        title: 'Инструменты',
        contentCollection: 'docs',
        contentFilters: [
          { field: 'path', operator: 'LIKE', value: '/docs/tools/%' }
        ]
      },
      {
        title: 'Справочник API',
        contentCollection: 'docs',
        contentFilters: [
          { field: 'path', operator: 'LIKE', value: '/docs/api-reference/%' }
        ]
      },
      {
        title: 'Рецепты',
        contentCollection: 'docs',
        contentFilters: [
          { field: 'path', operator: 'LIKE', value: '/docs/examples/%' }
        ]
      }
    ],
    notes: [
      'Текст собран автоматически из страниц этого сайта (bx-shef/b24-js-sdk).'
    ]
  },

  mcp: {
    // Включается NUXT_MCP_ENABLED=true на рабочем сайте (Dockerfile в deploy/).
    // The bare `import.meta.dev` branch must stay standalone so Nuxt statically
    // replaces it during `nuxt prepare` — that generates the #nuxt-mcp-toolkit
    // alias that server/api/ai.post.ts imports (otherwise typecheck breaks).
    enabled: process.env.NUXT_MCP_ENABLED === 'true' ? true : import.meta.dev,
    name: 'bx-shef JS SDK',
    // Версия сервера — версия пакета SDK, как в ответах инструментов (#205)
    version: pkg.version,
    route: `/mcp/`, // ${baseUrl}
    browserRedirect: '/docs/getting-started/ai/mcp',
    // Раздел «MCP-сервер» в llms.txt пишет docs/server/plugins/llms.ts — по-русски и с рабочими ссылками.
    // Раздел модуля был английским, а его ссылки шли через замену на /raw/…md: /raw/mcp.md отвечал 500.
    llms: false
  },

  ogImage: {
    zeroRuntime: true,
    security: {
      renderTimeout: 60000
    }
  },

  schemaOrg: {
    // Издатель сайта — bx-shef (форк), а не Битрикс24 (#205)
    identity: {
      type: 'Organization',
      name: 'bx-shef',
      logo: '/apple-touch-icon.png',
      sameAs: [
        'https://github.com/bx-shef'
      ]
    }
  }
})
