import type { NavigationMenuItem } from '@bxshefby/b24ui-nuxt'
import { VIBECODING_URL } from '~~/shared/vibecoding'
import { createSharedComposable } from '@vueuse/core'

const isExamples = (path: string) => path === '/docs/examples' || path.startsWith('/docs/examples/')

const _useHeader = () => {
  const route = useRoute()

  // Сообщество и документация REST — русские для всех (решение владельца 2026-11-28): разработчики сидят
  // в русском чате, переключать их по языку браузера не нужно.
  const tgLink = computed(() => 'https://t.me/bitrix24apps')
  const b24DocsLink = computed(() => 'https://apidocs.bitrix24.ru/')

  // Ресурсы — одни и те же в меню компьютера и в бургер-меню телефона (#71: на телефоне их не было)
  const resourceLinks = computed<NavigationMenuItem[]>(() => [
    // Каталог шаблонов Bitrix24 UI — как в меню «Ресурсы» сайта UI (bx-shef/b24-ui#226)
    {
      label: 'Шаблоны',
      description: 'Готовые шаблоны приложений на Bitrix24 UI',
      icon: 'i-bx24-outline-form',
      to: 'https://b24-ui.bx-shef.by/templates/',
      target: '_blank'
    },
    {
      label: 'B24 UI',
      description: 'Интерфейс приложений в стиле Битрикс24',
      icon: 'i-bx24-outline-browser',
      to: 'https://b24-ui.bx-shef.by/',
      target: '_blank'
    },
    {
      label: 'B24 Icons',
      description: 'Иконки Битрикс24 для Vue и React',
      icon: 'i-bx24-outline-barcode',
      to: 'https://b24-icons.bx-shef.by/',
      target: '_blank'
    },
    {
      label: 'Сообщество',
      description: 'Сообщество в Telegram',
      icon: 'i-bx24-outline-earth',
      to: tgLink.value,
      target: '_blank'
    },
    {
      label: 'REST API',
      description: 'REST API Битрикс24 и приложения Маркета',
      icon: 'i-bx24-common-service-bitrix24',
      to: b24DocsLink.value,
      target: '_blank'
    }
  ])

  // Четыре пункта, как у UI (#178): разделы документации — в боковом меню /docs (layouts/docs.vue), иначе
  // шапка не вмещает переключатель семейства на 1280–1535 px.
  const desktopLinks = computed<NavigationMenuItem[]>(() => [
    {
      label: 'Документация',
      to: '/docs/getting-started',
      active: route.path.startsWith('/docs/') && !isExamples(route.path)
    },
    {
      label: 'Примеры',
      to: '/docs/examples',
      active: isExamples(route.path)
    },
    {
      label: 'Создать с AI',
      to: VIBECODING_URL,
      target: '_blank'
    },
    {
      label: 'Ресурсы',
      type: 'trigger',
      children: resourceLinks.value
    }
  ])

  // Разделы документации — вверху бокового меню /docs на компьютере (#178): из шапки они ушли
  const sectionLinks = computed<NavigationMenuItem[]>(() => [
    { label: 'Начало работы', to: '/docs/getting-started', icon: 'i-bx24-outline-play-l', active: route.path.startsWith('/docs/getting-started') },
    { label: 'Действия', to: '/docs/actions', icon: 'i-bx24-outline-developer-resources', active: route.path.startsWith('/docs/actions') },
    { label: 'Точки входа', to: '/docs/entry-points', icon: 'i-bx24-outline-demonstration-on', active: route.path.startsWith('/docs/entry-points') },
    { label: 'Инструменты', to: '/docs/tools', icon: 'i-bx24-outline-settings-l', active: route.path.startsWith('/docs/tools') },
    { label: 'Справочник API', to: '/docs/api-reference', icon: 'i-bx24-editor-enclose-text-in-code-tag', active: route.path.startsWith('/docs/api-reference') }
  ])

  const mobileLinks = computed<NavigationMenuItem[]>(() => [
    {
      label: 'Быстрый старт',
      to: '/docs/getting-started',
      icon: 'i-bx24-outline-play-l',
      active: route.path.startsWith('/docs/getting-started')
    },
    {
      label: 'Действия',
      to: '/docs/actions',
      icon: 'i-bx24-file-type-terminal',
      active: route.path.startsWith('/docs/actions')
    },
    {
      label: 'Точки входа',
      to: '/docs/entry-points',
      icon: 'i-bx24-file-type-terminal',
      active: route.path.startsWith('/docs/entry-points')
    },
    {
      label: 'Инструменты',
      to: '/docs/tools',
      icon: 'i-bx24-file-type-terminal',
      active: route.path.startsWith('/docs/tools')
    },
    {
      label: 'Справочник API',
      to: '/docs/api-reference',
      icon: 'i-bx24-file-type-terminal',
      active: route.path.startsWith('/docs/api-reference')
    },
    {
      label: 'Примеры',
      to: '/docs/examples',
      icon: 'i-bx24-crm-item',
      active: route.path === '/docs/examples' || route.path.startsWith('/docs/examples/')
    },
    {
      label: 'Создать с AI',
      to: VIBECODING_URL,
      icon: 'i-bx24-outline-ai-stars',
      target: '_blank'
    },
    {
      label: 'Ресурсы',
      icon: 'i-bx24-outline-earth',
      defaultOpen: false,
      children: resourceLinks.value
    },
    {
      label: 'Заявка на разработку',
      to: '/request?source=header',
      icon: 'i-bx24-crm-item',
      active: route.path === '/request'
    },
    {
      label: 'GitHub',
      to: 'https://github.com/bx-shef/b24-js-sdk',
      icon: 'i-bx24-social-github',
      target: '_blank',
      b24ui: {
        linkLeadingIcon: 'size-[20px] ms-[4px] me-[4px]'
      }
    }
  ])

  return {
    desktopLinks,
    mobileLinks,
    sectionLinks,
    b24DocsLink,
    tgLink
  }
}

export const useHeader = /* @__PURE__ */ createSharedComposable(_useHeader)
