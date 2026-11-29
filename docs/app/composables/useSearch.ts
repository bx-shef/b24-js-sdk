import type { ContentSearchLink } from '@bxshefby/b24ui-nuxt'

export function useSearch() {
  const route = useRoute()
  // const { restApiVersions } = useRestApiVersions()
  const { track } = useAnalytics()
  // @memo this for NUXT.UI.docs
  const { open, messages } = useChat()
  const { isEnabled: isAssistantEnabled } = useAssistant()

  // @memo this for docus
  // const { open: openAIChat } = useAIChat()
  // const { open: openContentSearch } = useContentSearch()

  const searchTerm = ref('')

  function onSelect() {
    track('AI Chat Opened', { source: 'search', hasSearchTerm: !!searchTerm.value })

    // @memo this for NUXT.UI.docs
    if (searchTerm.value) {
      messages.value = [...messages.value, {
        id: String(Date.now()),
        role: 'user',
        parts: [{ type: 'text', text: searchTerm.value }]
      }]
    }

    open.value = true

    // @memo this for docus
    // openContentSearch.value = false
    // openAIChat(searchTerm.value, true)
  }

  const links = computed(() => [
    isAssistantEnabled.value && {
      label: 'Спросить AI',
      description: 'Спросите AI-помощника: он отвечает по документации через наш MCP-сервер.',
      icon: 'i-bx24-outline-robot',
      kbds: ['meta', 'i'],
      b24ui: {
        itemLeadingIcon: 'text-primary group-data-highlighted:not-group-data-disabled:text-primary-copilot'
      },
      onSelect
    },
    {
      label: 'Быстрый старт',
      description: 'С чего начать работу с SDK.',
      icon: 'i-bx24-outline-play-l',
      to: '/docs/getting-started/',
      active: route.path.startsWith('/docs/getting-started')
    },
    {
      label: 'Действия',
      description: 'Вызовы REST API Битрикс24: call, callList, fetchList, batch и другие.',
      icon: 'i-bx24-outline-developer-resources',
      to: '/docs/actions/',
      active: route.path.startsWith('/docs/actions')
    },
    {
      label: 'Точки входа',
      description: 'B24Frame, B24Hook, B24OAuth, помощники и Pull.',
      icon: 'i-bx24-outline-developer-resources',
      to: '/docs/entry-points/',
      active: route.path.startsWith('/docs/entry-points')
    },
    {
      label: 'Инструменты',
      description: 'Логгер, лимитеры, ядро, утилиты, типы и коды ошибок.',
      icon: 'i-bx24-outline-developer-resources',
      to: '/docs/tools/',
      active: route.path.startsWith('/docs/tools')
    },
    {
      label: 'GitHub',
      description: 'Репозиторий SDK на GitHub.',
      icon: 'i-bx24-social-github',
      to: 'https://github.com/bx-shef/b24-js-sdk',
      target: '_blank'
    }
  ].filter(link => !!link) as ContentSearchLink[]) // @memo: use filter: `isAssistantEnabled`

  const groups = computed(() => [])

  return {
    links,
    groups,
    searchTerm
  }
}
