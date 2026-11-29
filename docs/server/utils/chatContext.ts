/**
 * Контекст запроса к чату помощника: фреймворк, версия REST API и текущая страница (#134, A1).
 *
 * Раньше клиент слал в поле `restApiVersion` версию REST (`rest-api-ver2` / `rest-api-ver3`), а сервер читал его
 * как фреймворк (`vue` / `nuxt`) — и всегда считал, что у пользователя Nuxt, а выбранную версию REST не видел.
 * Теперь это два разных поля. Старое поле понимаем, пока у посетителей открыта прежняя версия страницы.
 */

export type ChatFramework = 'nuxt' | 'vue' | 'node'
export type ChatRestVersion = 'v2' | 'v3'

export interface ChatContext {
  /** Фреймворк, если его назвал клиент; иначе модель выбирает по точке входа или спрашивает */
  framework?: ChatFramework
  restVersion: ChatRestVersion
  /** Путь страницы документации без лишних символов */
  page?: string
}

const FRAMEWORKS: readonly ChatFramework[] = ['nuxt', 'vue', 'node']

export function parseChatContext(body: Record<string, unknown> | null | undefined): ChatContext {
  const framework = FRAMEWORKS.find(name => name === body?.framework)

  let restVersion: ChatRestVersion = 'v2'
  if (body?.restVersion === 'v3' || body?.restVersion === 'v2') {
    restVersion = body.restVersion
  } else if (body?.restApiVersion === 'rest-api-ver3') {
    restVersion = 'v3'
  }

  // Только путь документации: иначе через поле в системный промпт уходило бы до 300 знаков произвольного текста
  const page = typeof body?.currentPage === 'string' && /^\/docs\/[\w\-/.]{0,294}$/.test(body.currentPage)
    ? body.currentPage
    : undefined

  return { framework, restVersion, page }
}

/** Часть системного промпта о контексте пользователя */
export function contextPrompt(context: ChatContext): string {
  const lines: string[] = []

  lines.push(context.restVersion === 'v3'
    ? 'The user has selected **REST API v3** on the site: prefer `b24.actions.v3.*` examples and v3 method names, unless the question is about v2.'
    : 'The user has selected **REST API v2** on the site: prefer `b24.actions.v2.*` examples and v2 method names, unless the question is about v3.')
  lines.push('Do not confuse the REST API version (v2 / v3) with the SDK version (`@bxshefby/b24jssdk` 3.x).')

  if (context.framework === 'node') {
    lines.push('The user writes server code in **Node.js**: use `B24Hook` (inbound webhook) or `B24OAuth` (OAuth application).')
  } else if (context.framework) {
    lines.push(`The user's framework is **${context.framework === 'vue' ? 'Vue' : 'Nuxt'}**: browser code inside a Bitrix24 application uses \`B24Frame\`${context.framework === 'nuxt' ? ' (the `@bxshefby/b24jssdk-nuxt` module)' : ''}.`)
  } else {
    lines.push('The framework is unknown: choose by entry point — `B24Frame` runs in the browser inside a Bitrix24 application (Vue, Nuxt or plain JS); `B24Hook` and `B24OAuth` run on a server (Node.js). If the question does not make it clear, ask.')
  }

  if (context.page) {
    lines.push(`The user is currently viewing the documentation page at \`${context.page}\`. Read that page first if the question seems related, but do not limit yourself to it.`)
  }

  return lines.join('\n')
}
