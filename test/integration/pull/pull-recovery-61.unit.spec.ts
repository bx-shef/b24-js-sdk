/**
 * Восстановление Pull-клиента (#61). Поведение — как у основного клиента ядра
 * (`pull/client/pull.client.js`, его грузят порталы по умолчанию; замер на живых
 * порталах 01.12.2026): паузы 0,5 / 15 / 45 / 600 / 3600 с, без автоповтора после
 * ошибки загрузки конфига. Плюс исправления ошибок: stop() гасит идущий перезапуск,
 * повторный start() не дублирует коннекторы, ответ сервера в `getUsersLastSeen`.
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
  it.each([[0, 0.5], [1, 15], [3, 45], [5, 600], [10, 3600]])('попытка %s — %s с (+ до 20 %%), как основной клиент ядра', (attempt, base) => {
    const client = createClient()
    for (let i = 0; i < 20; i++) {
      const delay = internals(client).getConnectionAttemptDelay(attempt)
      expect(delay).toBeGreaterThanOrEqual(base)
      expect(delay).toBeLessThanOrEqual(base * 1.2)
    }
    client.destroy()
  })

  it('start(): ошибка конфига отклоняет промис без автоповтора — как основной клиент ядра', async () => {
    vi.useFakeTimers()
    const client = createClient()
    internals(client).loadConfig = () => Promise.reject({ status: 500 })

    await expect(client.start()).rejects.toEqual({ status: 500 })

    expect(internals(client)._restartTimeout).toBeNull()
    client.destroy()
  })

  function captureErrors(client: PullClient): unknown[] {
    const errors: unknown[] = []
    ;(client as unknown as { onCustomEvent: (name: string, args: unknown[]) => void }).onCustomEvent = (name, args) => {
      if (name === 'onPullError') {
        errors.push(args[0])
      }
    }
    return errors
  }

  const startCheck = (client: PullClient) => (client as unknown as { startCheckConfig: () => void }).startCheckConfig()

  it.each([
    ['401', { status: 401 }],
    ['403', { status: 403 }],
    ['AUTHORIZE_ERROR', { status: 400, code: 'AUTHORIZE_ERROR' }],
    ['WRONG_AUTH_TYPE', { status: 200, code: 'WRONG_AUTH_TYPE' }]
  ])('restart(): %s — AUTHORIZE_ERROR и запущенная проверка конфига останавливается', async (_label, error) => {
    vi.useFakeTimers()
    const client = createClient()
    const c = internals(client)
    startCheck(client)
    expect(c._checkInterval).not.toBeNull()
    c.loadConfig = () => Promise.reject(error)
    const errors = captureErrors(client)

    client.restart(CloseReasons.CONFIG_EXPIRED, 'test')
    await vi.advanceTimersByTimeAsync(0)

    expect(errors).toEqual(['AUTHORIZE_ERROR'])
    expect(c._checkInterval).toBeNull()
    expect(c._restartTimeout).toBeNull()
    client.destroy()
  })

  it('restart(): другая ошибка — проверка конфига остаётся и повторяет перезапуск через минуту', async () => {
    vi.useFakeTimers()
    const client = createClient()
    const c = internals(client)
    startCheck(client)
    let calls = 0
    c.loadConfig = () => {
      calls++
      return Promise.reject({ status: 500 })
    }
    const errors = captureErrors(client)

    client.restart(CloseReasons.CONFIG_EXPIRED, 'test')
    await vi.advanceTimersByTimeAsync(0)
    expect(calls).toBe(1)
    expect(c._checkInterval).not.toBeNull()

    await vi.advanceTimersByTimeAsync(60_000)
    expect(calls).toBe(2)
    expect(errors).toEqual([])
    client.destroy()
  })

  it('stop() во время перезапуска, который затем падает с 401: ни события, ни действий', async () => {
    vi.useFakeTimers()
    const client = createClient()
    const c = internals(client)
    let failLater!: () => void
    c.loadConfig = () => new Promise((_, reject) => {
      failLater = () => reject({ status: 401 })
    })
    const errors = captureErrors(client)

    client.restart(CloseReasons.CONFIG_EXPIRED, 'test')
    client.stop()
    failLater()
    await vi.advanceTimersByTimeAsync(0)

    expect(errors).toEqual([])
    client.destroy()
  })

  it('start(): ошибка конфига останавливает проверку конфига', async () => {
    const client = createClient()
    const c = internals(client)
    startCheck(client)
    c.loadConfig = () => Promise.reject({ status: 500 })
    await expect(client.start()).rejects.toEqual({ status: 500 })
    expect(c._checkInterval).toBeNull()
    client.destroy()
  })

  it('stop() во время перезапуска: ни подключения, ни повторов', async () => {
    vi.useFakeTimers()
    const client = createClient()
    const c = internals(client)
    const connect = vi.fn(() => Promise.resolve())
    c.connect = connect

    let okLater!: () => void
    c.loadConfig = () => new Promise((resolve) => {
      (c as unknown as { _config: unknown })._config = { ...VALID_CONFIG }
      okLater = () => resolve({ ...VALID_CONFIG })
    })
    client.restart(CloseReasons.CONFIG_EXPIRED, 'test')
    client.stop()
    okLater()
    await vi.advanceTimersByTimeAsync(40_000)

    expect(connect).not.toHaveBeenCalled()
    client.destroy()
  })

  it('restart() на клиенте после неудачного start() создаёт коннекторы и подключается', async () => {
    vi.useFakeTimers()
    defineGlobal('window', { WebSocket: function WebSocketStub() {}, addEventListener() {}, removeEventListener() {} })
    const client = createClient()
    const c = internals(client)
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

    client.restart(CloseReasons.CONFIG_EXPIRED, 'manual')
    await vi.advanceTimersByTimeAsync(0)

    expect(c._connectors.webSocket).not.toBeNull()
    expect(connect).toHaveBeenCalledTimes(1)
    client.destroy()
  })

  it('start() после restart() не создаёт коннекторы и обработчики окна второй раз', async () => {
    vi.useFakeTimers()
    let listeners = 0
    defineGlobal('window', {
      WebSocket: function WebSocketStub() {},
      addEventListener() {
        listeners++
      },
      removeEventListener() {}
    })
    const client = createClient()
    const c = internals(client)
    c.loadConfig = async () => {
      (c as unknown as { _config: unknown })._config = { ...VALID_CONFIG }
      return { ...VALID_CONFIG }
    }
    c.connect = () => Promise.reject(new Error('still offline'))

    client.restart(CloseReasons.CONFIG_EXPIRED, 'manual')
    await vi.advanceTimersByTimeAsync(0)
    const connectors = { ...c._connectors }
    const after = listeners
    expect(connectors.webSocket).not.toBeNull()

    const init = vi.spyOn(c, 'init')
    await expect(client.start()).rejects.toThrow('still offline')
    expect(init).not.toHaveBeenCalled()
    expect(c._connectors.webSocket).toBe(connectors.webSocket)
    expect(listeners).toBe(after)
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

describe('pull: JSON-RPC без ожидания ответа (#61)', () => {
  it('timeout = 0 — отправить и не ждать: промис выполняется сразу', async () => {
    const { JsonRpc } = await import('../../../packages/jssdk/src/pullClient/json-rpc')
    const sent: string[] = []
    const rpc = new JsonRpc({ connector: { send: (frame: string) => {
      sent.push(frame)
      return true
    } } as never, handlers: {} })
    await expect(rpc.executeOutgoingRpcCommand('ping', {}, 0)).resolves.toBeUndefined()
    expect(sent).toHaveLength(1)
  })

  it('не отправилось — отказ без таймера', async () => {
    vi.useFakeTimers()
    const { JsonRpc } = await import('../../../packages/jssdk/src/pullClient/json-rpc')
    const rpc = new JsonRpc({ connector: { send: () => false } as never, handlers: {} })
    await expect(rpc.executeOutgoingRpcCommand('ping', {}, 5)).rejects.toThrow('not connected')
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('pull: сдвиг времени без serverTime (#61)', () => {
  it('pull.application.config.get без serverTime — сдвиг 0, а не NaN', async () => {
    const client = createClient()
    const c = internals(client) as Internals & { _config: unknown }
    c._config = null
    c._restClient = { actions: { v2: { call: { make: () => Promise.resolve({
      getData: () => ({ result: { server: { config_timestamp: 1 }, channels: {}, publicChannels: {}, api: { revision_web: 19 } } })
    }) } } } }
    const config = await c.loadConfig('test') as { server: { timeShift: number } }
    expect(config.server.timeShift).toBe(0)
    client.destroy()
  })
})
