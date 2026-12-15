import axios, { AxiosHeaders } from 'axios'
import { SdkError } from '../sdk-error'

export type DownloadOptions = {
  /** Maximum decoded file size in bytes. */
  maxBytes: number
  /** Whole request including the response body, in milliseconds. */
  timeout?: number
  sameOriginOnly?: true
  noRedirects?: true
  /** Trusted Node HTTPS agent, e.g. for a portal using a private CA. */
  agent?: { maxSockets: number, destroy(): void, createConnection: (...args: never[]) => unknown }
}

class DownloadError extends SdkError {}

function failure(code: string, status: number): SdkError {
  // A DOWNLOAD_URL may contain the access token. Do not attach the transport error.
  return new DownloadError({ code: 'JSSDK_DOWNLOAD_' + code, description: 'Portal file download failed.', status })
}

function portalFile(origin: string, url: string): string {
  try {
    const target = new URL(url)
    if (target.protocol === 'https:' && !target.username && !target.password
      && target.origin === new URL(origin).origin) return target.href
  } catch {
    // Never propagate URL parser errors containing the input.
  }
  throw failure('ORIGIN', 400)
}

function checkStatus(status: number): void {
  if (status >= 300 && status < 400) throw failure('REDIRECT', status)
  if (status !== 200) throw failure('HTTP', status)
}

// Use the Node adapter directly for an explicitly supplied agent. In particular,
// never inherit REST credentials, interceptors, proxy settings or transforms.
async function withAgent(url: string, options: DownloadOptions, signal: AbortSignal): Promise<Uint8Array> {
  const response = await axios.getAdapter('http')({
    method: 'get', url, headers: new AxiosHeaders(), httpsAgent: options.agent,
    maxRedirects: 0, proxy: false, responseType: 'stream', signal,
    validateStatus: () => true
  })
  const body: AsyncIterable<Uint8Array> & { destroy(): void } = response.data
  try {
    checkStatus(response.status)
    return await collect(body, options.maxBytes)
  } finally {
    body.destroy()
  }
}

async function* chunks(stream: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = stream.getReader()
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      yield value
    }
  } finally {
    reader.releaseLock()
  }
}

async function withFetch(url: string, maxBytes: number, signal: AbortSignal): Promise<Uint8Array> {
  const response = await fetch(url, {
    signal, redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store'
  })
  if (response.type === 'opaqueredirect') throw failure('REDIRECT', 302)
  checkStatus(response.status)
  if (!response.body) throw failure('RESPONSE', 502)
  return collect(chunks(response.body), maxBytes)
}

async function collect(stream: AsyncIterable<Uint8Array>, maxBytes: number): Promise<Uint8Array> {
  let bytes = new Uint8Array(0)
  let size = 0
  for await (const part of stream) {
    const next = size + part.byteLength
    if (next > maxBytes) throw failure('SIZE', 413)
    if (next > bytes.length) {
      const larger = new Uint8Array(Math.min(maxBytes, Math.max(next, bytes.length * 2)))
      larger.set(bytes)
      bytes = larger
    }
    bytes.set(part, size)
    size = next
  }
  return bytes.length === size ? bytes : bytes.slice(0, size)
}

export async function downloadPortalFile(origin: string, url: string, options: DownloadOptions): Promise<Uint8Array> {
  const timeout = options?.timeout ?? 30000
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 2147483647
    || !Number.isSafeInteger(options?.maxBytes) || options.maxBytes <= 0
    || (options.sameOriginOnly !== undefined && options.sameOriginOnly !== true)
    || (options.noRedirects !== undefined && options.noRedirects !== true)) {
    throw failure('OPTIONS', 400)
  }
  if (options.agent !== undefined && (!options.agent || typeof options.agent !== 'object' || !('addRequest' in options.agent)
    || typeof options.agent.addRequest !== 'function')) throw failure('OPTIONS', 400)
  const target = portalFile(origin, url)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    return options.agent
      ? await withAgent(target, options, controller.signal)
      : await withFetch(target, options.maxBytes, controller.signal)
  } catch (error) {
    if (controller.signal.aborted) throw failure('TIMEOUT', 504)
    if (error instanceof DownloadError) throw error
    throw failure('TRANSPORT', 502)
  } finally {
    clearTimeout(timer)
    controller.abort()
  }
}
