// Временная диагностика #230: наблюдение за порталом DURATION_MIN минут из одной точки.
// Каждые 15 с: server.time, deferredBatch (создание → done → ссылка → файл), openapi. Таймаут 90 с — видно,
// приходит ли ответ позже 30 с или не приходит вовсе. Без секретов: время UTC, адрес буквой, коды, мс, байты.
import https from 'node:https'
import dns from 'node:dns/promises'
const hook = new URL(process.env.B24_HOOK.replace(/\/?$/, '/'))
const ips = [...new Set((await dns.lookup(hook.hostname, { all: true, family: 4 })).map(a => a.address))].sort()
const label = ip => String.fromCharCode(65 + ips.indexOf(ip))
const v3 = hook.href.replace('/rest/', '/rest/api/')
const WHERE = process.env.WHERE || '?'
function req(urlStr, ip, body) {
  const u = new URL(urlStr)
  return new Promise((resolve) => {
    const t0 = Date.now(); let ttfb = null; let bytes = 0; const chunks = []
    const r = https.request({ host: ip, servername: u.hostname, path: u.pathname + u.search, method: body ? 'POST' : 'GET', agent: false,
      headers: { host: u.hostname, ...(body ? { 'content-type': 'application/json' } : {}) }, timeout: 90000 }, (res) => {
      ttfb = Date.now() - t0
      res.on('data', c => { bytes += c.length; chunks.push(c) })
      res.on('end', () => resolve({ s: res.statusCode, ttfb, ms: Date.now() - t0, bytes, buf: Buffer.concat(chunks) }))
    })
    r.on('timeout', () => { r.destroy(); resolve({ s: 'TIMEOUT', ttfb, ms: Date.now() - t0, bytes }) })
    r.on('error', e => resolve({ s: 'ERR ' + e.code, ttfb, ms: Date.now() - t0, bytes }))
    if (body) r.write(JSON.stringify(body)); r.end()
  })
}
const js = r => { try { return JSON.parse(r.buf.toString()) } catch { return null } }
const short = r => `${r.s} ${r.ms}мс${r.ttfb === null ? ' (без заголовков)' : ''}${typeof r.s === 'number' ? '' : ' ' + r.bytes + 'Б'}`
const end = Date.now() + Number(process.env.DURATION_MIN || 20) * 60000
let i = 0
while (Date.now() < end) {
  const ip = ips[i++ % ips.length]; const at = new Date().toISOString().slice(11, 19)
  const t = await req(hook.href + 'server.time.json', ip)
  const add = await req(v3 + 'rest.deferredbatch.add', ip, { fields: { commands: [{ method: 'rest.scope.list', query: {} }, { method: 'rest.scope.list', query: {} }] } })
  const id = js(add)?.result?.item?.id
  let file = { s: '-', ms: 0, ttfb: 0, bytes: 0 }; let link = { s: '-', ms: 0, ttfb: 0 }
  if (id) {
    for (let k = 0; k < 20; k++) { const g = await req(v3 + 'rest.deferredbatch.get', ip, { id }); if (js(g)?.result?.item?.status === 'done') break; await new Promise(r => setTimeout(r, 1000)) }
    link = await req(v3 + 'rest.deferredbatch.downloadresult', ip, { id })
    const url = js(link)?.result?.downloadUrl
    if (url) file = await req(url, ip)
    await req(v3 + 'rest.deferredbatch.delete', ip, { id })
  }
  const big = await req(v3 + 'rest.documentation.openapi', ip)
  const slow = [t, add, link, file, big].some(r => r.ms > 10000 || typeof r.s !== 'number')
  console.log(`${WHERE} ${at} ${label(ip)} | time ${short(t)} | add ${short(add)} | ссылка ${short(link)} | файл ${short(file)} | openapi ${short(big)}${slow ? '  <<< МЕДЛЕННО' : ''}`)
  await new Promise(r => setTimeout(r, 15000))
}
