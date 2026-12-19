// Public inputs: MCP documentation, the REST Skill, and llms.txt.
const timeout = 12_000
const missingMethodCode = 'BITRIX_REST_V3_EXCEPTION_METHODNOTFOUNDEXCEPTION'

function check(condition) {
  if (!condition) throw new Error('Acceptance check failed')
}

let step = '01_SETUP'
let b24
const watchdog = setTimeout(() => {
  console.error('FAIL', step, 'DEADLINE')
  process.exit(1)
}, 95_000)

try {
  const { ApiVersion, B24Hook, crmReadVersion } = await import('@bxshefby/b24jssdk')
  const webhook = new URL(process.env.B24_HOOK)
  const segments = webhook.pathname.split('/').filter(Boolean)
  check(webhook.protocol === 'https:' && segments[0] === 'rest' && segments.length === 3)
  console.log('::add-mask::' + webhook.host)
  console.log('::add-mask::' + segments[2])
  b24 = B24Hook.fromWebhookUrl(webhook.href, {
    restrictionParams: { maxRetries: 1, retryOnNetworkError: false },
    httpOptions: { adapter: 'http', timeout, maxRedirects: 0, proxy: false }
  })

  // One Axios instance per public REST version. Keep only fields used by assertions.
  const requests = []
  const responses = []
  for (const [version, apiVersion] of [['v2', ApiVersion.v2], ['v3', ApiVersion.v3]]) {
    const { ajaxClient } = b24.getHttpClient(apiVersion)
    ajaxClient.interceptors.request.use((config) => {
      requests.push(version)
      config.maxRedirects = 0
      return config
    })
    const observe = (response) => {
      if (!response) return
      responses.push({
        version,
        status: response.status,
        errorCode: response.data?.error?.code,
        hasResult: Object.hasOwn(response.data ?? {}, 'result')
      })
    }
    ajaxClient.interceptors.response.use(
      (response) => {
        observe(response)
        return response
      },
      (error) => {
        observe(error.response)
        throw error
      }
    )
  }

  function checkRequests(...expected) {
    check(requests.join(',') === expected.join(','))
    requests.length = 0
  }

  step = '02_OPENAPI'
  const discovery = await b24.actions.v3.call.make({ method: 'rest.documentation.openapi', timeout: 35_000 })
  const doc = discovery.isSuccess && discovery.getData()?.result
  check(typeof doc?.openapi === 'string' && doc.paths && typeof doc.paths === 'object')
  const { paths } = doc
  checkRequests('v3')
  console.log('OK', step)

  step = '03_CRM_VERSION'
  const entities = [[2, 'deal'], [1, 'lead'], [3, 'contact'], [4, 'company']]
  const published = entities.filter(([id]) => crmReadVersion(id, 'list', paths) === 'v3')
  const withCount = published.find(([id]) => crmReadVersion(id, 'aggregate', paths) === 'v3')
  const entity = withCount ?? published[0]
  check(entity)
  const [entityTypeId, segment] = entity
  const method = `crm.${segment}.list`
  check(paths[`/${method}`]?.post)
  console.log('OK', step)

  const filter = [['id', '=', 0]]
  const params = { filter, select: ['id'], pagination: { limit: 1 } }
  const v2Fallback = {
    method: 'crm.item.list',
    params: { entityTypeId, filter: { id: 0 }, select: ['id'], start: 0 }
  }

  step = '04_PRESENT_V3_NO_FALLBACK'
  const direct = await b24.actions.auto.call.make({ method, params, v2Fallback, timeout })
  checkRequests('v3')
  check(direct.isSuccess)
  const directItems = direct.getData()?.result?.items
  check(Array.isArray(directItems) && directItems.length === 0)
  console.log('OK', step)

  step = '05_ABSENT_V3_FALLBACK'
  // Use the documented v2 read method on the v3 endpoint only if OpenAPI omits it.
  check(!Object.hasOwn(paths, '/crm.item.list'))
  responses.length = 0
  const fallback = await b24.actions.auto.call.make({ method: v2Fallback.method, params, v2Fallback, timeout })
  checkRequests('v3', 'v2')
  check(responses.length === 2)
  const [rejected, accepted] = responses
  check(rejected.version === 'v3' && [200, 400, 404].includes(rejected.status))
  check(rejected.errorCode === missingMethodCode && !rejected.hasResult)
  check(accepted.version === 'v2' && fallback.isSuccess)
  check(fallback.getQuery().method === v2Fallback.method)
  const fallbackItems = fallback.getData()?.result?.items
  check(Array.isArray(fallbackItems) && fallbackItems.length === 0)
  console.log('OK', step)

  step = '06_CRM_PAGE_AND_COUNT'
  if (!withCount) {
    console.error('FAIL', step, 'V3_AGGREGATE_UNPUBLISHED')
    process.exitCode = 1
  } else {
    const aggregateMethod = `crm.${segment}.aggregate`
    check(paths[`/${aggregateMethod}`]?.post)
    let batchChecked = false
    b24.getHttpClient(ApiVersion.v3).ajaxClient.interceptors.request.use((config) => {
      const commands = config.data
      check(new URL(config.url, webhook.origin).pathname.endsWith('/batch') && Array.isArray(commands) && commands.length === 2)
      const [list, count] = commands
      check(list.method === method && count.method === aggregateMethod)
      check(JSON.stringify(list.query?.filter) === JSON.stringify(filter))
      check(JSON.stringify(count.query?.filter) === JSON.stringify(filter))
      check(JSON.stringify(count.query?.select?.count) === '["id"]')
      batchChecked = true
      return config
    })
    const page = await b24.actions.v3.listWithCount.make({ method, filter, select: ['id'], limit: 1 })
    checkRequests('v3')
    check(batchChecked)
    const data = page.isSuccess && page.getData()
    check(Array.isArray(data?.items) && data.items.length === 0 && data.count === '0')
    console.log('OK', step, 'V3', 'items=0 count=0 (string)')
  }
} catch {
  console.error('FAIL', step)
  process.exitCode = 1
} finally {
  try {
    b24?.destroy()
  } catch {
    console.error('FAIL', '08_CLEANUP')
    process.exitCode = 1
  } finally {
    clearTimeout(watchdog)
  }
}
