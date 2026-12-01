/**
 * Два одновременных connect() и сокет, который ещё открывается (#61, как в клиенте ядра):
 * каждый ожидающий получает ответ, а открывающийся сокет не рвётся.
 */
import { describe, it, expect, afterEach } from 'vitest'
import { PullClient } from '../../../packages/jssdk/src/pullClient/client'
import { WebSocketConnector } from '../../../packages/jssdk/src/pullClient/web-socket-connector'
import type { TypeB24 } from '../../../packages/jssdk/src/types/b24'
import { defineGlobal, restoreGlobal } from '../../0_setup/browser-globals'

afterEach(() => {
  restoreGlobal('window')
  restoreGlobal('WebSocket')
})

function createClient(): PullClient {
  return new PullClient({
    b24: {} as unknown as TypeB24,
    userId: 1,
    siteId: 'test',
    serverEnabled: true,
    skipStorageInit: true,
    skipCheckRevision: true
  })
}

type Internals = {
  connect: () => Promise<void>
  _connectors: Record<string, unknown>
  _connectionType: string
  onWebSocketOpen: () => void
  onWebSocketError: (error: unknown) => void
}

function withFakeConnector(client: PullClient): Internals {
  const c = client as unknown as Internals
  c._connectors.webSocket = { connected: false, connect() {}, disconnect() {}, setLogger() {} }
  c._connectionType = 'webSocket'
  return c
}

describe('pull: несколько ожидающих connect() (#61)', () => {
  it('оба промиса выполняются при открытии соединения', async () => {
    const client = createClient()
    const c = withFakeConnector(client)
    const first = c.connect()
    const second = c.connect()
    c.onWebSocketOpen()
    await expect(Promise.all([first, second])).resolves.toBeDefined()
    client.destroy()
  })

  it('оба отклоняются при ошибке, даже если ошибка пришла как undefined', async () => {
    const client = createClient()
    const c = withFakeConnector(client)
    const first = c.connect()
    const second = c.connect()
    c.onWebSocketError(undefined)
    const results = await Promise.allSettled([first, second])
    expect(results.map(r => r.status)).toEqual(['rejected', 'rejected'])
    client.destroy()
  })
})

describe('pull: WebSocketConnector не рвёт открывающийся сокет (#61)', () => {
  it('connect() при CONNECTING оставляет сокет как есть', () => {
    let created = 0
    defineGlobal('window', { WebSocket: function WebSocketStub() {} })
    const connector = new WebSocketConnector({
      parent: { getConnectionPath: () => 'wss://push.example/ws' } as never,
      onOpen() {},
      onMessage() {},
      onDisconnect() {},
      onError() {}
    })
    let closed = 0
    const socket = { readyState: 0, close: () => closed++, removeEventListener() {}, addEventListener() {} }
    ;(connector as unknown as { _socket: unknown, _socketCreatedAt: number })._socket = socket
    ;(connector as unknown as { _socketCreatedAt: number })._socketCreatedAt = Date.now()
    defineGlobal('WebSocket', function () {
      created++
      return socket
    })

    connector.connect()

    expect(closed).toBe(0)
    expect(created).toBe(0)
    expect((connector as unknown as { _socket: unknown })._socket).toBe(socket)
  })

  it('сокет, который открывается дольше 30 с, заменяется новым', () => {
    let created = 0
    const fresh = { readyState: 0, close() {}, removeEventListener() {}, addEventListener() {} }
    defineGlobal('WebSocket', function () {
      created++
      return fresh
    })
    const connector = new WebSocketConnector({
      parent: { getConnectionPath: () => 'wss://push.example/ws' } as never,
      onOpen() {},
      onMessage() {},
      onDisconnect() {},
      onError() {}
    })
    let closed = 0
    const stuck = { readyState: 0, close: () => closed++, removeEventListener() {}, addEventListener() {} }
    ;(connector as unknown as { _socket: unknown })._socket = stuck
    ;(connector as unknown as { _socketCreatedAt: number })._socketCreatedAt = Date.now() - 31_000

    connector.connect()

    expect(closed).toBe(1)
    expect(created).toBe(1)
    expect((connector as unknown as { _socket: unknown })._socket).toBe(fresh)
  })
})

describe('pull: destroy() отпускает ожидающих connect() (#61)', () => {
  it('ожидающий connect() отклоняется, а не висит', async () => {
    const client = createClient()
    const c = withFakeConnector(client)
    const waiting = c.connect()
    client.destroy()
    await expect(waiting).rejects.toThrow('destroyed')
  })
})

describe('pull: start(config) берёт переданный конфиг (#61)', () => {
  it('без configTimestamp в конструкторе портал повторно не спрашивается', async () => {
    defineGlobal('window', { WebSocket: function WebSocketStub() {}, addEventListener() {}, removeEventListener() {} })
    const client = createClient()
    const rest = { calls: 0 }
    const c = client as unknown as { _restClient: unknown, connect: () => Promise<void> }
    c._restClient = { actions: { v2: { call: { make: () => {
      rest.calls++
      return Promise.reject(new Error('should not be called'))
    } } } } }
    c.connect = () => Promise.resolve()
    const future = new Date(Date.now() + 3_600_000).toISOString()

    await expect(client.start({
      server: { config_timestamp: 5, websocket_enabled: true },
      api: { revision_web: 19 },
      channels: { private: { id: 'PRIV', start: new Date().toISOString(), end: future, type: 'private' } },
      publicChannels: {},
      jwt: null,
      exp: 0
    } as never)).resolves.toBe(true)
    expect(rest.calls).toBe(0)
    client.destroy()
  })
})
