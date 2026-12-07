// Временная диагностика #230: время TCP-соединения, TLS и ответа отдельно, к каждому адресу портала.
// server.time — маленький ответ, чтобы размер не влиял. Таймаут 90 с. Без секретов.
import https from 'node:https'
import dns from 'node:dns/promises'
const hook = new URL(process.env.B24_HOOK.replace(/\/?$/, '/'))
const ips = [...new Set((await dns.lookup(hook.hostname, { all: true, family: 4 })).map(a => a.address))].sort()
const label = ip => String.fromCharCode(65 + ips.indexOf(ip))
const WHERE = process.env.WHERE || '?'
function probe(ip) {
  return new Promise((resolve) => {
    const t0 = Date.now(); let tcp = null; let tls = null
    const r = https.request({ host: ip, servername: hook.hostname, path: hook.pathname + 'server.time.json', agent: false, headers: { host: hook.hostname }, timeout: 90000 }, (res) => {
      const ttfb = Date.now() - t0; res.resume(); res.on('end', () => resolve({ s: res.statusCode, tcp, tls, ttfb }))
    })
    r.on('socket', s => { s.once('connect', () => { tcp = Date.now() - t0 }); s.once('secureConnect', () => { tls = Date.now() - t0 }) })
    r.on('timeout', () => { r.destroy(); resolve({ s: 'TIMEOUT', tcp, tls, ttfb: null }) })
    r.on('error', e => resolve({ s: 'ERR ' + e.code, tcp, tls, ttfb: null }))
    r.end()
  })
}
const end = Date.now() + Number(process.env.DURATION_MIN || 10) * 60000
const stats = {}
while (Date.now() < end) {
  for (const ip of ips) {
    const at = new Date().toISOString().slice(11, 19)
    const r = await probe(ip); const k = label(ip)
    stats[k] ??= { n: 0, slow: 0, slowTcp: 0 }; stats[k].n++
    const slow = r.ttfb === null || r.ttfb > 5000
    if (slow) { stats[k].slow++; if (r.tcp === null || r.tcp > 3000) stats[k].slowTcp++ }
    if (slow) console.log(`${WHERE} ${at} ${k}: ${r.s} tcp ${r.tcp ?? '—'} мс, tls ${r.tls ?? '—'} мс, ответ ${r.ttfb ?? '—'} мс  <<< МЕДЛЕННО`)
  }
  await new Promise(r => setTimeout(r, 3000))
}
for (const [k, v] of Object.entries(stats)) console.log(`${WHERE} итог ${k}: запросов ${v.n}, медленных ${v.slow}, из них из-за TCP-соединения ${v.slowTcp}`)
