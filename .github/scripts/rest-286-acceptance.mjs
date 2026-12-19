import { B24Hook } from '../../candidate/packages/jssdk/dist/esm/index.mjs'

const errorsToLog = new Set([
  'ECONNABORTED',
  'ETIMEDOUT',
  'REQUEST_TIMEOUT',
  'ACCESS_DENIED',
  'insufficient_scope',
  'BITRIX_REST_V3_EXCEPTION_ACCESSDENIEDEXCEPTION',
  'BITRIX_REST_V3_EXCEPTION_METHODNOTFOUNDEXCEPTION'
])

async function check(label, run, required = true) {
  try {
    const { result, passed } = await run()
    if (passed) {
      console.log(label + ': passed')
      return
    }
    const status = result?.getStatus?.()
    const codes = [...(result?.getErrors() ?? [])].map(error => error.code).filter(code => errorsToLog.has(code))
    const reason = Number.isInteger(status) && status > 0 ? 'HTTP ' + status : 'no HTTP status'
    console.log(`::${required ? 'error' : 'warning'}::${label}: ${reason}${codes.length ? ', ' + codes.join(', ') : ''}`)
  } catch (error) {
    const code = errorsToLog.has(error?.code) ? error.code : 'request or response error'
    console.log(`::${required ? 'error' : 'warning'}::${label}: ${code}`)
  }
  if (required) process.exitCode = 1
}

try {
  const webhook = new URL(process.env.B24_HOOK)
  const parts = webhook.pathname.split('/').filter(Boolean)
  const secret = parts.at(-1)
  if (webhook.protocol !== 'https:' || parts[0] !== 'rest' || !secret || parts.length < 3) throw new Error('Invalid test webhook.')
  console.log('::add-mask::' + webhook.host)
  console.log('::add-mask::' + secret)

  const sdk = B24Hook.fromWebhookUrl(webhook.href, { httpOptions: { maxRedirects: 0, proxy: false, timeout: 25_000 } })
  // CRM ids are positive. Probe only empty lists and select only the id field.
  const v2 = { method: 'crm.item.list', params: { entityTypeId: 4, filter: { id: 0 }, select: ['id'], start: 0 }, requestId: 'rest286-v2', timeout: 25_000 }
  const v3 = { method: 'crm.company.list', params: { filter: [['id', '=', 0]], select: ['id'], pagination: { limit: 1 } }, requestId: 'rest286-v3', timeout: 25_000 }
  const isEmptyList = (result) => {
    const items = result.getData()?.result?.items
    return result.isSuccess && Array.isArray(items) && items.length === 0
  }

  await check('REST v2 empty list', async () => {
    const result = await sdk.actions.v2.call.make(v2)
    return { result, passed: isEmptyList(result) }
  })

  await check('REST v3 empty list', async () => {
    const result = await sdk.actions.auto.call.make(v3)
    return { result, passed: isEmptyList(result) }
  })

  await check('REST fallback after a missing v3 method', async () => {
    const result = await sdk.actions.auto.call.make({ ...v3, method: v2.method, v2Fallback: v2 })
    return { result, passed: isEmptyList(result) && result.getQuery().requestId === v2.requestId }
  })

  await check('REST v3 empty list and zero count', async () => {
    const result = await sdk.actions.v3.listWithCount.make({ method: v3.method, filter: v3.params.filter, select: v3.params.select, limit: 1 })
    const data = result.getData()
    return { result, passed: result.isSuccess && data?.count === '0' && Array.isArray(data.items) && data.items.length === 0 }
  })

  await check('REST v3 OpenAPI discovery', async () => {
    const result = await sdk.actions.v3.call.make({ method: 'rest.documentation.openapi', timeout: 35_000 })
    const paths = result.getData()?.result?.paths
    return { result, passed: result.isSuccess && paths && typeof paths === 'object' && !Array.isArray(paths) }
  }, false)
} catch {
  console.log('::error::Invalid test webhook configuration.')
  process.exitCode = 1
}
