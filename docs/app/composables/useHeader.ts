import type { NavigationMenuItem } from '@bxshefby/b24ui-nuxt'
import { createSharedComposable } from '@vueuse/core'

const _useHeader = () => {
  const route = useRoute()

  // Сообщество и документация REST — русские для всех (решение владельца 2026-11-28): разработчики сидят
  // в русском чате, переключать их по языку браузера не нужно.
  const tgLink = computed(() => 'https://t.me/bitrix24apps')
  const b24DocsLink = computed(() => 'https://apidocs.bitrix24.ru/')

  // Ресурсы — одни и те же в меню компьютера и в бургер-меню телефона (#71: на телефоне их не было)
  const resourceLinks = computed<NavigationMenuItem[]>(() => [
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

  const desktopLinks = computed<NavigationMenuItem[]>(() => [
    {
      label: 'Документация',
      to: '/docs/getting-started',
      active: route.path.startsWith('/docs/getting-started')
    },
    {
      label: 'Действия',
      to: '/docs/actions',
      active: route.path.startsWith('/docs/actions')
    },
    {
      label: 'Точки входа',
      to: '/docs/entry-points',
      active: route.path.startsWith('/docs/entry-points')
    },
    {
      label: 'Инструменты',
      to: '/docs/tools',
      active: route.path.startsWith('/docs/tools')
    },
    {
      label: 'Справочник API',
      to: '/docs/api-reference',
      active: route.path.startsWith('/docs/api-reference')
    },
    {
      label: 'Примеры',
      to: '/docs/examples',
      active: route.path === '/docs/examples' || route.path.startsWith('/docs/examples/')
    },
    {
      label: 'Ресурсы',
      type: 'trigger',
      children: resourceLinks.value
    }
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
    b24DocsLink,
    tgLink
  }
}

export const useHeader = /* @__PURE__ */ createSharedComposable(_useHeader)
