import type { ContentNavigationItem } from '@nuxt/content'
import type { ContentNavigationLink } from '@bxshefby/b24ui-nuxt'
import { findPageChildren, findPageBreadcrumb } from '@nuxt/content/utils'
import { mapContentNavigation } from '@bxshefby/b24ui-nuxt/utils/content'
import { withoutTrailingSlash } from 'ufo'
import { navigationCategories as categories, OTHER_CATEGORY_TITLE } from '../utils/navigation-categories'

const ICONS = {
  layers: 'i-bx24-outline-layers',
  item: 'i-bx24-crm-item',
  none: undefined
}

function groupChildrenByCategory(items: ContentNavigationItem[], slug: string): ContentNavigationItem[] {
  if (!items.length) {
    return []
  }

  const groups: ContentNavigationItem[] = []

  const categorized: Record<string, ContentNavigationItem[]> = {}
  const uncategorized: ContentNavigationItem[] = []

  // Remove icons while grouping
  for (const item of items) {
    item.path = withoutTrailingSlash(item.path)
    if (item.category) {
      categorized[item.category as string] = categorized[item.category as string] || []
      categorized[item.category as string]?.push(item)
    } else {
      uncategorized.push(item)
    }
  }

  if (uncategorized.length) {
    const withChildren = uncategorized.filter(item => item.children?.length)
      ?.map(item => ({ ...item, children: item.children?.map(child => ({ ...child, path: withoutTrailingSlash(child.path), icon: undefined })) }))
    const withoutChildren = uncategorized.filter(item => !item.children?.length)

    if (withoutChildren.length) {
      groups.push({
        title: 'Обзор',
        type: 'trigger' as const,
        /** @memo this path */
        path: `/docs/${slug}`,
        children: withoutChildren?.map(item => ({ ...item, icon: undefined }))
      })
    }

    groups.push(...withChildren)
  }

  const knownCategories = categories[slug] || []
  const knownIds = new Set(knownCategories.map(category => category.id))

  for (const category of knownCategories) {
    if (categorized[category.id]?.length) {
      groups.push({
        title: category.title,
        type: 'trigger' as const,
        icon: ICONS[category.icon],
        /**
         * @memo this path
         */
        path: `/docs/${slug}`,
        // No `class` here. It used to be
        // `'restApiVersion' in category ? [`${category.restApiVersion}-only`] : undefined`,
        // but no entry in the `categories` map above has that field, so the
        // test was always false and the value always `undefined` — while the
        // code read as though categories supported a version badge. Per-page
        // version filtering is real and lives in `filterChildrenByRestapiVersion`
        // below; it just never applied at the category level. (#139)
        children: categorized[category.id]
      })
    }
  }

  // Страницы с категорией, которой нет в списке раздела, не должны пропадать из меню
  const other = Object.entries(categorized)
    .filter(([id]) => !knownIds.has(id))
    .flatMap(([, list]) => list)
  if (other.length) {
    groups.push({
      title: OTHER_CATEGORY_TITLE,
      type: 'trigger' as const,
      path: `/docs/${slug}`,
      children: other
    })
  }

  return groups
}

function resolveNavigationIcon(item: ContentNavigationItem) {
  return item
  // let icon = item.icon
  // if (item.path.startsWith('/docs/components')) {
  //   icon = 'i-lucide-square-code'
  // }
  // if (item.path.startsWith('/docs/composables')) {
  //   icon = 'i-lucide-square-function'
  // }
  // if (item.path.startsWith('/docs/typography')) {
  //   icon = 'i-lucide-square-pilcrow'
  // }

  // return {
  //   ...item,
  //   icon
  // }
}

function filterChildrenByRestapiVersion(item: ContentNavigationItem, restApiVersion: string): ContentNavigationItem {
  const filteredChildren = item.children?.filter((child) => {
    if (child.path.startsWith('/docs/components')) {
      return true
    }

    if (child.restApiVersion && child.restApiVersion !== restApiVersion) {
      return false
    }
    return true
  })?.map(child => filterChildrenByRestapiVersion(resolveNavigationIcon(child), restApiVersion))

  return {
    ...item,
    children: filteredChildren?.length ? filteredChildren : undefined
  }
}

function processNavigationItem(item: ContentNavigationItem, parent?: ContentNavigationItem): ContentNavigationItem | ContentNavigationItem[] {
  if (item.shadow) {
    return item.children?.flatMap(child => processNavigationItem(child, item)) || []
  }

  return {
    ...item,
    title: parent?.title ? parent.title : item.title,
    badge: parent?.badge || item.badge,
    class: [item.restApiVersion && `${item.restApiVersion}-only`].filter(Boolean),
    // @memo Visibility control
    b24ui: {
      childItem: [item.restApiVersion && `${item.restApiVersion}-only`].filter(Boolean).join(' ')
    },
    children: item.children?.length ? item.children?.flatMap(child => processNavigationItem(child)) : undefined
  }
}

/**
 * Вид левого меню (#181, порт bx-shef/b24-ui #189) — как у прежнего меню сайта на `B24NavigationMenu`
 * (вертикальный пункт `.menu-item-vertical` тех же токенов air: высота 38px,
 * 15px, скругление `--menu-item-border-radius`, активный — фон и цвет
 * `--menu-item-*-active`), без линии-«дерева» и полосы подсветки
 * `B24ContentNavigation`. Активный пункт узнаём по `aria-current="page"`
 * (у страниц `exact`), поэтому переменные активного — через `aria-[current=page]:`.
 * Hover в тёмной теме — `--ui-color-design-plain-na-focused-bg`: штатный
 * `--menu-item-background-hover` там 3% чёрного, его почти не видно.
 */
export const contentNavigationB24ui = {
  root: 'font-[family-name:var(--ui-font-family-secondary)]',
  list: 'mx-0 mt-0',
  listWithChildren: 'ms-0 border-0',
  item: 'ps-0 ms-0 mt-(--menu-item-block-stack-space)',
  itemWithChildren: 'ps-0 ms-0 mt-(--menu-item-block-stack-space) data-[state=open]:mb-0',
  link: [
    'menu-item-vertical min-w-9.5 h-9.5 min-h-9.5 p-1.5 gap-0',
    'rounded-(--menu-item-border-radius) font-(--ui-font-weight-normal) text-(length:--ui-font-size-lg)',
    'text-(--menu-item-color) hover:text-(--menu-item-color) bg-(--menu-item-background)',
    'hover:bg-(--menu-item-background-hover) dark:hover:bg-(--ui-color-design-plain-na-focused-bg)',
    'aria-[current=page]:[--menu-item-color:var(--menu-item-color-active)]',
    'aria-[current=page]:[--menu-item-background:var(--menu-item-background-active)]',
    'aria-[current=page]:leading-9 dark:aria-[current=page]:hover:bg-(--menu-item-background-active)',
    'before:hidden after:hidden',
    'focus-visible:ring-inset focus-visible:ring-1 focus-visible:ring-(--ui-color-base-4)'
  ].join(' '),
  linkLeadingIcon: [
    'size-6.5 text-(--ui-color-base-5) group-hover:text-(--ui-color-design-selection-content-icon)',
    'group-aria-[current=page]:text-current group-aria-[current=page]:group-hover:text-current'
  ].join(' '),
  trigger: 'font-(--ui-font-weight-normal)',
  linkTitle: 'truncate ms-[9px]',
  linkTrailing: 'static ms-auto',
  // бейдж — в правом верхнем углу пункта, заливкой ссылки (белый текст ≥ 4,5:1)
  linkTrailingBadge: 'absolute top-1 end-1.5 bg-(--ui-color-accent-main-link)',
  linkTrailingBadgeSize: 'xs'
}

/** Заголовок группы — подпись прежнего меню: 13px, 70%, без фона и наведения. */
const GROUP_LINK = [
  'h-5.5 min-h-5.5 mt-2.5 p-0 ps-0 pe-0 rounded-none cursor-default',
  'text-(length:--ui-font-size-sm) text-legend hover:text-legend opacity-70',
  'bg-transparent hover:bg-transparent dark:hover:bg-transparent'
].join(' ')

/**
 * Пункт `@nuxt/content` -> пункт `B24ContentNavigation`.
 * - значок группы — у каждой страницы группы, как в прежнем меню; у заголовка группы значка нет;
 * - бейдж из frontmatter (строка) — заливкой;
 * - группа «только REST API v2/v3» прячется целиком (`li`), а не только заголовок;
 * - у страницы `exact`: активная ссылка получает `aria-current="page"`.
 */
function toContentNavigationLink(item: ContentNavigationItem, groupIcon?: string): ContentNavigationLink {
  const { class: cls, badge, children, icon, ...rest } = item as ContentNavigationItem & { class?: string[] }
  const versionClass = cls?.length ? cls.join(' ') : undefined
  const base = {
    ...rest,
    path: withoutTrailingSlash(item.path),
    badge: typeof badge === 'string' && badge ? { label: badge, color: 'air-primary-alert' } : undefined
  }

  if (children?.length) {
    return {
      ...base,
      b24ui: { link: GROUP_LINK, linkTitle: 'ms-[9px]', ...(versionClass ? { itemWithChildren: versionClass } : {}) },
      children: children.map(child => toContentNavigationLink(child, (icon as string | undefined) ?? groupIcon))
    } as ContentNavigationLink
  }

  return {
    ...base,
    icon: groupIcon ?? icon,
    exact: true,
    ...(versionClass ? { b24ui: { item: versionClass } } : {})
  } as ContentNavigationLink
}

export const useNavigation = (navigation: Ref<ContentNavigationItem[] | undefined>) => {
  const { restApiVersion } = useRestApiVersions()

  const rootNavigation = computed(() =>
    navigation.value?.[0]?.children?.map(item => processNavigationItem(item)) as ContentNavigationItem[]
  )

  const navigationByRestApiVersion = computed(() =>
    rootNavigation.value?.map(item => filterChildrenByRestapiVersion(item, restApiVersion.value)).map((item) => {
      return {
        ...item,
        path: withoutTrailingSlash(item.path),
        children: (item?.children || []).map((child) => {
          return { ...child, path: withoutTrailingSlash(child.path) }
        })
      }
    })
  )

  const navigationByCategory = computed(() => {
    const route = useRoute()

    const slug = route.params.slug?.[0] as string
    const children = findPageChildren(navigation?.value, `/docs/${slug}`, { indexAsChild: true })

    return groupChildrenByCategory(children, slug)
  })

  /**
   * @memo this path
   */
  function findSurround(path: string): [ContentNavigationItem | undefined, ContentNavigationItem | undefined] {
    const pathFormatted = withoutTrailingSlash(path)
    const flattenNavigation = navigationByCategory.value
      // @memo: while remove filterChildrenByFramework -> ?.flatMap(item => item?.children) ?? []
      ?.flatMap(item => filterChildrenByRestapiVersion(item, restApiVersion.value)?.children) ?? []

    const index = flattenNavigation.findIndex(item => item?.path === pathFormatted)

    if (index === -1) {
      return [undefined, undefined]
    }

    const surround: [ContentNavigationItem | undefined, ContentNavigationItem | undefined] = [flattenNavigation[index - 1], flattenNavigation[index + 1]]

    if (surround[0]) {
      surround[0].path = withoutTrailingSlash(surround[0].path)
    }
    if (surround[1]) {
      surround[1].path = withoutTrailingSlash(surround[1].path)
    }

    return surround
  }

  function findBreadcrumb(path: string) {
    const breadcrumb = findPageBreadcrumb(navigation?.value, path, { indexAsChild: true })

    return mapContentNavigation(breadcrumb).map(({ icon, ...link }) => link)
  }

  /**
   * Дерево левого меню для `B24ContentNavigation`: группы раздела и страницы внутри. Пути без слеша на конце —
   * как у ссылок сайта (autoSubfolderIndex: false), иначе `href` сервера и клиента расходятся при гидратации.
   */
  const contentNavigationByCategory = computed<ContentNavigationLink[]>(() =>
    (navigationByCategory.value ?? []).map(group => toContentNavigationLink(group))
  )

  return {
    rootNavigation,
    navigationByCategory,
    contentNavigationByCategory,
    navigationByRestApiVersion,
    findSurround,
    findBreadcrumb
  }
}
