import { B24Hook } from '../../candidate/packages/jssdk/dist/esm/index.mjs'

const inconclusive = []
let phase = 'test webhook configuration'
try {
  const webhook = new URL(process.env.B24_HOOK)
  const parts = webhook.pathname.split('/').filter(Boolean)
  const secret = parts.at(-1)
  if (webhook.protocol !== 'https:' || parts[0] !== 'rest' || !secret || parts.length < 3) throw new Error(phase)
  console.log('::add-mask::' + webhook.host)
  console.log('::add-mask::' + secret)

  const sdk = B24Hook.fromWebhookUrl(webhook.href, { httpOptions: { maxRedirects: 0, proxy: false, timeout: 15_000 } })
  const v2 = { method: 'crm.item.list', params: { entityTypeId: 4, filter: { id: 0 }, select: ['id'] }, requestId: 'rest286-v2', timeout: 15_000 }
  const v3 = { method: 'crm.company.list', params: { filter: [['id', '=', 0]], select: ['id'], pagination: { limit: 1 } }, requestId: 'rest286-v3', timeout: 15_000 }

  // CRM ids are positive. These requests exercise the portal without exposing records.
  phase = 'REST v2 empty CRM list'
  const v2Result = await sdk.actions.v2.call.make(v2)
  if (!v2Result.isSuccess || v2Result.getData()?.result?.items?.length !== 0) throw new Error(phase)
  console.log('REST v2 empty list passed.')

  phase = 'REST v3 OpenAPI discovery'
  const description = await sdk.actions.v3.call.make({ method: 'rest.documentation.openapi', timeout: 15_000 })
  const paths = description.getData()?.result?.paths
  if (!description.isSuccess || !paths || typeof paths !== 'object' || Array.isArray(paths)) throw new Error(phase)
  const has = (method) => {
    const path = '/' + method
    const operation = Object.hasOwn(paths, path) ? paths[path]?.post : undefined
    return Boolean(operation && typeof operation === 'object' && !Array.isArray(operation))
  }
  console.log('REST v3 OpenAPI discovery passed.')

  if (has(v3.method)) {
    phase = 'REST v3 empty CRM list'
    const result = await sdk.actions.auto.call.make(v3)
    if (!result.isSuccess || result.getData()?.result?.items?.length !== 0) throw new Error(phase)
    console.log('Configured REST auto read passed with an advertised v3 method.')
  } else {
    inconclusive.push('crm.company.list is absent from the portal OpenAPI')
  }

  if (!has(v2.method)) {
    phase = 'REST fallback to v2 when the v3 method is absent'
    const result = await sdk.actions.auto.call.make({ ...v3, method: v2.method, v2Fallback: v2 })
    if (!result.isSuccess || result.getQuery().requestId !== v2.requestId || result.getData()?.result?.items?.length !== 0) throw new Error(phase)
    console.log('REST fallback returned the expected empty v2 list.')
  } else {
    inconclusive.push('the selected v2 method is also present in v3')
  }

  if (has(v3.method) && has('crm.company.aggregate')) {
    phase = 'REST v3 named batch list and count'
    const result = await sdk.actions.v3.listWithCount.make({ method: v3.method, filter: v3.params.filter, select: v3.params.select, limit: 1 })
    if (!result.isSuccess || result.getData()?.count !== '0' || result.getData()?.items.length !== 0) throw new Error(phase)
    console.log('REST v3 list and count returned an empty list and zero.')
  } else {
    inconclusive.push('crm.company.list or crm.company.aggregate is absent from the portal OpenAPI')
  }

  for (const reason of inconclusive) console.log('::warning::Not measured: ' + reason)
  if (inconclusive.length) {
    console.log('::error::The portal did not support all live acceptance scenarios.')
    process.exitCode = 2
  }
} catch {
  console.log('::error::The pinned candidate did not pass ' + phase + '. No portal response or credential was logged.')
  process.exitCode = 1
}
