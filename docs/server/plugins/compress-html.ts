import { brotliCompressSync, constants, gzipSync } from 'node:zlib'

/**
 * Сжатие страниц, которые собирает сервер (P1, 02.12). Страницы документации не пререндерятся: меню и вкладки
 * зависят от версии REST API в cookie, готовый HTML отдал бы всем разметку v2. Прокси прода ответы не сжимает
 * (проверено curl: нет Content-Encoding), HTML страницы Batch — около 1 МБ. Статику сжимает compressPublicAssets.
 */
const MIN_BYTES = 1024

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('render:response', (response, { event }) => {
    if (typeof response.body !== 'string' || response.body.length < MIN_BYTES) return
    const headers = (response.headers ??= {}) as Record<string, string>
    if (headers['content-encoding'] || headers['Content-Encoding']) return
    const accept = String(getRequestHeader(event, 'accept-encoding') ?? '')
    let body: Buffer
    let encoding: string
    if (/\bbr\b/.test(accept)) {
      // Качество 5 — быстро на каждый запрос и почти как максимальное по размеру для HTML
      body = brotliCompressSync(response.body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })
      encoding = 'br'
    } else if (/\bgzip\b/.test(accept)) {
      body = gzipSync(response.body, { level: 6 })
      encoding = 'gzip'
    } else {
      return
    }
    response.body = body as unknown as string
    headers['content-encoding'] = encoding
    headers.vary = headers.vary ? `${headers.vary}, Accept-Encoding` : 'Accept-Encoding'
    delete headers['content-length']
  })
})
