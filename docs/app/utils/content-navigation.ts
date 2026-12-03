import type { ContentNavigationItem } from '@nuxt/content'
import type { ContentNavigationLink } from '@bxshefby/b24ui-nuxt'
import { withoutTrailingSlash } from 'ufo'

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
export function toContentNavigationLink(item: ContentNavigationItem, groupIcon?: string): ContentNavigationLink {
  const { class: cls, badge, children, icon, ...rest } = item as ContentNavigationItem & { class?: string[] }
  const versionClass = cls?.length ? cls.join(' ') : undefined
  const base = {
    ...rest,
    path: withoutTrailingSlash(item.path),
    // Строка из frontmatter — заливкой; объект ({ label, color }) — как есть
    badge: typeof badge === 'string' ? (badge ? { label: badge, color: 'air-primary-alert' } : undefined) : badge || undefined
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

/**
 * Фильтр левого меню по строке (#181): оставляет страницы, подходящие под `match`, на любой глубине; группа
 * без подходящих страниц прячется.
 */
export function filterContentNavigation(items: ContentNavigationLink[], match: (item: ContentNavigationLink) => boolean): ContentNavigationLink[] {
  return items.flatMap((item) => {
    if (!item.children?.length) return match(item) ? [item] : []
    const children = filterContentNavigation(item.children, match)
    return children.length ? [{ ...item, children }] : []
  })
}
