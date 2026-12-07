// Временная диагностика #230: тот же deferredBatch через собранный SDK, N раз подряд.
// MODE=keepalive — как есть (общий пул соединений Node), MODE=fresh — без keep-alive.
// Печатаем только номер прогона, исход, время шагов и номер сокета скачивания (переиспользован или новый).
import https from 'node:https'
import http from 'node:http'
const { B24Hook } = await import(new URL('../../packages/jssdk/dist/esm/index.mjs', import.meta.url))
if (process.env.MODE === 'fresh') {
  https.globalAgent = new https.Agent({ keepAlive: false })
  http.globalAgent = new http.Agent({ keepAlive: false })
}
// Скачивание: время до заголовков и тела, сколько байт пришло — через подмену https.request (только для /download/).
const orig = https.request
https.request = function (...a) {
  const req = orig.apply(this, a)
  const opt = typeof a[0] === 'object' && !(a[0] instanceof URL) ? a[0] : (a[1] || {})
  if (String(opt.path || '').includes('/download/')) {
    const t0 = Date.now(); let bytes = 0
    const hdr = Object.keys(opt.headers || {}).join(',')
    req.once('socket', s => s.once('secureConnect', () => console.log(`   скачивание: TLS за ${Date.now() - t0} мс; заголовки запроса: ${hdr}`)))
    req.once('response', (res) => {
      console.log(`   скачивание: ответ ${res.statusCode} через ${Date.now() - t0} мс, длина ${res.headers['content-length']}, enc ${res.headers['content-encoding'] || '-'}`)
      res.on('data', c => { bytes += c.length })
      res.once('end', () => console.log(`   скачивание: тело ${bytes} Б за ${Date.now() - t0} мс`))
    })
    req.once('close', () => console.log(`   скачивание: соединение закрыто через ${Date.now() - t0} мс, получено ${bytes} Б`))
  }
  return req
}
const b24 = B24Hook.fromWebhookUrl(process.env.B24_HOOK)
const N = Number(process.env.N || 10); let ok = 0
for (let i = 1; i <= N; i++) {
  const t0 = Date.now()
  const res = await b24.actions.v3.deferredBatch.make({ calls: [['rest.scope.list', {}], ['rest.scope.list', {}]], pollInterval: 1000, timeout: 120000 })
  if (res.isSuccess) ok++
  console.log(`${process.env.MODE} прогон ${i}: ${res.isSuccess ? 'ok, строк ' + res.getData().length : 'ОШИБКА ' + res.getErrorMessages().join('; ').slice(0, 120)} за ${Date.now() - t0} мс`)
  if (process.env.PAUSE) await new Promise(r => setTimeout(r, Number(process.env.PAUSE)))
}
console.log(`${process.env.MODE}: успешно ${ok} из ${N}`)
