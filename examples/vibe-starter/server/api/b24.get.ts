import { createVibeHandler } from '@bxshefby/b24jssdk'
import { toWebRequest } from 'h3'

// Deploy only behind the VibeCode Gateway. Keep both values private.
export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event)
  if (!config.vibeAppKey) throw createError({ statusCode: 503 })
  return createVibeHandler({
    appKey: config.vibeAppKey,
    entities: config.vibeAllowDeals === true ? { deals: { scope: 'crm', select: ['id', 'title'] } } : {}
  })(toWebRequest(event))
})
