/**
 * Восстановление Pull-клиента — правки по сверке с JS-клиентом ядра `pull` (#61):
 * паузы переподключения не длиннее минуты, повтор после ошибки загрузки конфига
 * (в том числе 401/403), ответ сервера в `getUsersLastSeen`.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { PullClient } from '../../../packages/jssdk/src/pullClient/client'
import { CloseReasons } from '../../../packages/jssdk/src/types/pull'
import type { TypeB24 } from '../../../packages/jssdk/src/types/b24'
import { defineGlobal, restoreGlobal } from '../../0_setup/browser-globals'

function createClient(): PullClient {
  return new PullClient({
    b24: {} as unknown as TypeB24,
    userId: 42,
    siteId: 'test',
    serverEnabled: true,
    skipStorageInit: true,
    skipCheckRevision: true
  })
}

type Internals = {
  getConnectionAttemptDelay: (attempt: number) => number
  loadConfig: (reason?: string) => Promise<unknown>
  connect: () => Promise<void>
  _restartTimeout: unknown
  _checkInterval: unknown
  _jsonRpcAdapter: unknown
  _connectors: { webSocket: unknown, longPolling: unknown }
  _restClient: unknown
  init: () => void
}
const internals = (client: PullClient) => client as unknown as Internals

const VALID_CONFIG = { server: { config_timestamp: 1 }, channels: {}, publicChannels: {} }

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  restoreGlobal('window')
})

describe('pull: восстановление соединения (#61)', () => {
  it('пауза между попытками не длиннее минуты (с разбросом 20 %) — как у ядра', () => {
    const client = createClient()
    const delays = Array.from({ length: 50 }, (_, attempt) => internals(client).getConnectionAttemptDelay(attempt))
    expect(Math.max(...delays)).toBeLessThanOrEqual(72)
    // Первая попытка — сразу, дальше по нарастающей
    expect(delays[0]).toBeLessThan(1)
    expect(internals(client).getConnectionAttemptDelay(20)).toBeGreaterThanOrEqual(60)
    client.destroy()
  })

  it('start(): ошибка конфига отклоняет промис и ставит повторный запуск', async () => {
    vi.useFakeTimers()
    const client = createClient()
    internals(client).loadConfig = () => Promise.reject({ status: 500 })

    await expect(client.start()).rejects.toEqual({ status: 500 })

    expect(internals(client)._restartTimeout).not.toBeNull()
    client.destroy()
    expect(internals(client)._restartTimeout).toBeNull()
  })

  it('start(): после уничтожения клиента повтор не ставится', async () => {
    const client = createClient()
    let fail!: (e: unknown) => void
    internals(client).loadConfig = () => new Promise((_, reject) => {
      fail = reject
    })
    const started = client.start()
    client.destroy()
    fail({ status: 500 })
    await expect(started).rejects.toBeDefined()
    expect(internals(client)._restartTimeout).toBeNull()
  })

  it('повторный запуск после неудачного start() создаёт коннекторы и подключается', async () => {
    vi.useFakeTimers()
    defineGlobal('window', { WebSocket: function WebSocketStub() {}, addEventListener() {}, removeEventListener() {} })
    const client = createClient()
    const c = internals(client)
    // Настоящий loadConfig() сам заводит пустой конфиг перед загрузкой — заглушка делает так же
    let calls = 0
    c.loadConfig = async () => {
      (c as unknown as { _config: unknown })._config = { ...VALID_CONFIG }
      if (calls++ === 0) {
        throw { status: 503 }
      }
      return { ...VALID_CONFIG }
    }
    const connect = vi.fn(() => Promise.resolve())
    c.connect = connect

    await expect(client.start()).rejects.toEqual({ status: 503 })
    expect(c._connectors.webSocket).toBeNull()

    await vi.advanceTimersByTimeAsync(40_000)

    expect(c._connectors.webSocket).not.toBeNull()
    expect(connect).toHaveBeenCalledTimes(1)
    client.destroy()
  })

  it('restart(): на 401/403 сообщает об ошибке авторизации и пробует снова, а не сдаётся', async () => {
    vi.useFakeTimers()
    const client = createClient()
    const c = internals(client)
    c.loadConfig = () => Promise.reject({ status: 401 })
    const errors: unknown[] = []
    ;(client as unknown as { onCustomEvent: (name: string, args: unknown[]) => void }).onCustomEvent = (name, args) => {
      if (name === 'onPullError') {
        errors.push(args[0])
      }
    }

    client.restart(CloseReasons.CONFIG_EXPIRED, 'test')
    await vi.advanceTimersByTimeAsync(0)

    expect(errors).toEqual(['AUTHORIZE_ERROR'])
    expect(c._restartTimeout).not.toBeNull()
    client.destroy()
  })
})

describe('pull: getUsersLastSeen (#61)', () => {
  it('ответ push-сервера попадает в результат, REST не вызывается', async () => {
    const client = createClient()
    const rest = vi.fn()
    internals(client)._restClient = { actions: { v2: { call: { make: rest } } } }
    internals(client)._jsonRpcAdapter = { executeOutgoingRpcCommand: () => Promise.resolve({ 1: 0, 2: 120 }) }

    await expect(client.getUsersLastSeen([1, 2])).resolves.toEqual({ 1: 0, 2: 120 })
    expect(rest).not.toHaveBeenCalled()
    client.destroy()
  })

  it('кого сервер не знает — дозапрашивает через REST и объединяет ответы', async () => {
    const client = createClient()
    const rest = vi.fn(() => Promise.resolve({ getData: () => ({ result: { 3: '600' } }) }))
    internals(client)._restClient = { actions: { v2: { call: { make: rest } } } }
    internals(client)._jsonRpcAdapter = { executeOutgoingRpcCommand: () => Promise.resolve({ 1: 0 }) }

    await expect(client.getUsersLastSeen([1, 3])).resolves.toEqual({ 1: 0, 3: 600 })
    expect(rest).toHaveBeenCalledTimes(1)
    client.destroy()
  })

  it('без соединения — отказ, а не вечное ожидание', async () => {
    const client = createClient()
    internals(client)._jsonRpcAdapter = null
    await expect(client.getUsersLastSeen([1])).rejects.toThrow('jsonRpcAdapter not init')
    client.destroy()
  })
})
