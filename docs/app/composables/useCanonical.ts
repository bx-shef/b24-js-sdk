import { withoutTrailingSlash, joinURL } from 'ufo'
import type { MaybeRefOrGetter } from 'vue'
import { toValue } from 'vue'

export function useCanonical(markdownAlternate?: MaybeRefOrGetter<string | undefined>) {
  const route = useRoute()
  // const site = useSiteConfig()
  const config = useRuntimeConfig()
  // Один адрес для canonical и og:url
  const pageUrl = computed(() => joinURL(withoutTrailingSlash(`${config.public.canonicalUrl}${config.public.baseUrl}`), withoutTrailingSlash(route.path)))

  useHead({
    link: computed(() => {
      const siteUrl = withoutTrailingSlash(`${config.public.canonicalUrl}${config.public.baseUrl}`)

      const md = toValue(markdownAlternate)
      const alternateHref = md
        ? ((md.startsWith('https://') || md.startsWith('http://')) ? md : joinURL(siteUrl, md))
        : undefined

      // Built as one array literal on purpose. unhead's `ResolvableLink` is a union
      // discriminated on `rel` (`CanonicalLink` | `AlternateLink` | …), so the entries
      // have to stay contextually typed — an explicit `Array<{ rel: string, … }>`
      // annotation widens `rel` and then matches no branch of the union.
      return [
        { rel: 'canonical', href: pageUrl.value },
        ...(alternateHref ? [{ rel: 'alternate' as const, type: 'text/markdown', href: alternateHref }] : [])
      ]
    })
  })

  // og:url — тот же адрес, что canonical (#134, A5): без него превью ссылок брали адрес, по которому пришли.
  // Только абсолютный: сборка без адреса сайта даёт путь от корня, а такой og:url превью-боты не принимают
  useSeoMeta({
    ogUrl: () => /^https?:\/\//.test(pageUrl.value) ? pageUrl.value : undefined
  })
}
