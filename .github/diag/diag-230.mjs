// Временная диагностика #230 с раннера GitHub. Секреты не печатаем: адреса — буквами A/B, ссылки не выводим.
import https from 'node:https'
import dns from 'node:dns/promises'
const hook = new URL(process.env.B24_HOOK.replace(/\/?$/, '/'))
const ips = [...new Set((await dns.lookup(hook.hostname, { all: true, family: 4 })).map(a => a.address))].sort()
const label = ip => String.fromCharCode(65 + ips.indexOf(ip))
const v3 = hook.href.replace('/rest/', '/rest/api/')
console.log(`адресов IPv4: ${ips.length}; IPv6: ${(await dns.lookup(hook.hostname, { all: true, family: 6 }).catch(() => [])).length}`)
function req(urlStr, ip, { body, timeout = 30000 } = {}) {
  const u = new URL(urlStr)
  return new Promise((resolve) => {
    const t0 = Date.now(); let ttfb = null; let bytes = 0; const chunks = []; let firstByteBody = null
    const r = https.request({ host: ip, servername: u.hostname, path: u.pathname + u.search, method: body ? 'POST' : 'GET', agent: false,
      headers: { host: u.hostname, ...(body ? { 'content-type': 'application/json' } : {}) }, timeout }, (res) => {
      ttfb = Date.now() - t0
      res.on('data', c => { if (firstByteBody === null) firstByteBody = Date.now() - t0; bytes += c.length; chunks.push(c) })
      res.on('end', () => resolve({ status: res.statusCode, ttfb, ms: Date.now() - t0, bytes, buf: Buffer.concat(chunks), len: res.headers['content-length'], te: res.headers['transfer-encoding'] }))
    })
    let tls = null; let conn = null
    r.on('socket', s => { s.on('connect', () => { conn = Date.now() - t0 }); s.on('secureConnect', () => { tls = Date.now() - t0 }) })
    r.on('timeout', () => { r.destroy(); resolve({ status: 'TIMEOUT', ttfb, ms: Date.now() - t0, bytes, conn, tls, firstByteBody }) })
    r.on('error', e => resolve({ status: 'error ' + e.code, ms: Date.now() - t0, bytes, conn, tls }))
    if (body) r.write(JSON.stringify(body)); r.end()
  })
}
const call = async (ip, method, params) => { const r = await req(v3 + method, ip, { body: params }); try { return { r, j: JSON.parse(r.buf.toString()) } } catch { return { r, j: null } } }
const fmt = d => `HTTP ${d.status}, tcp ${d.conn ?? '-'} мс, tls ${d.tls ?? '-'} мс, заголовки ${d.ttfb ?? '-'} мс, всего ${d.ms} мс, ${d.bytes} Б из ${d.len ?? (d.te || '?')}`
const ROUNDS = Number(process.env.ROUNDS || 4)
console.log('\n== маленький ответ (server.time v2), по 5 раз на адрес')
for (const ip of ips) for (let i = 0; i < 5; i++) { const d = await req(hook.href + 'server.time.json', ip); console.log(`${label(ip)}: ${fmt(d)}`) }
console.log('\n== deferredBatch: создание → done → ссылка → файл, все пары адресов, раундов ' + ROUNDS)
for (let round = 1; round <= ROUNDS; round++) for (const createOn of ips) for (const dlOn of ips) {
  const add = await call(createOn, 'rest.deferredbatch.add', { fields: { commands: [{ method: 'rest.scope.list', query: {} }] } })
  const id = add.j?.result?.item?.id
  if (!id) { console.log(`р${round} создание на ${label(createOn)}: нет id, ${fmt(add.r)}`); continue }
  let status = ''; for (let i = 0; i < 30; i++) { const g = await call(createOn, 'rest.deferredbatch.get', { id }); status = g.j?.result?.item?.status; if (status === 'done' || status === 'failed') break; await new Promise(r => setTimeout(r, 1000)) }
  const link = await call(dlOn, 'rest.deferredbatch.downloadresult', { id })
  const url = link.j?.result?.downloadUrl
  const d = url ? await req(url, dlOn) : { status: 'нет ссылки ' + link.r.status, ms: 0, bytes: 0 }
  console.log(`р${round} создано ${label(createOn)} (${status}) → файл с ${label(dlOn)}: ${fmt(d)}`)
  await call(createOn, 'rest.deferredbatch.delete', { id })
}
console.log('\n== большой ответ (rest.documentation.openapi, ~1,6 МБ), по 3 раза на адрес')
for (const ip of ips) for (let i = 0; i < 3; i++) { const d = await req(v3 + 'rest.documentation.openapi', ip); console.log(`${label(ip)}: ${fmt(d)}`) }
