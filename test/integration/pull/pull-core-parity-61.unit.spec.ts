/**
 * Pull: поведение как у основного клиента ядра (`pull/client/pull.client.js`) — расхождения из сверки 03.12 (#61).
 * Внутренние поля и методы клиента трогаются напрямую: путь до них через живой push-сервер в unit-тесте не пройти.
 */
import { describe, it, expect, vi } from 'vitest'
import { B24Hook } from '../../../packages/jssdk/src/'
import { PullClient } from '../../../packages/jssdk/src/pullClient/client'
import { SubscriptionType, type TypePullClientParams } from '../../../packages/jssdk/src/types/pull'

type Internals = Record<string, any>

function createClient(): { client: PullClient, internals: Internals } {
  const b24 = B24Hook.fromWebhookUrl('https://example.bitrix24.com/rest/1/SECRET')
  const client = new PullClient({ b24: b24 as unknown as TypePullClientParams['b24'], userId: 1, skipStorageInit: true })
  return { client, internals: client as unknown as Internals }
}

describe('Pull: паритет с клиентом ядра (#61)', () => {
  it('ping и подписка на статус до start() — отказ, а не «успех» или вечное ожидание; отписка снимает колбэк локально', async () => {
    const { client, internals } = createClient()
    expect(internals._jsonRpcAdapter).toBeFalsy()
    await expect(client.ping()).rejects.toMatchObject({ code: 'JSSDK_PULL_SEND_REFUSED' })
    await expect(client.subscribeUserStatusChange(5, () => {})).rejects.toMatchObject({ code: 'JSSDK_PULL_SEND_REFUSED' })
    internals._userStatusCallbacks[5] = [() => {}]
    const cb = internals._userStatusCallbacks[5][0]
    await expect(client.unsubscribeUserStatusChange(5, cb)).resolves.toBeUndefined()
    expect(internals._userStatusCallbacks[5]).toEqual([])
  })

  it('sendMessage по JSON-RPC отправляет id получателей числами', async () => {
    const { client, internals } = createClient()
    const execute = vi.fn().mockResolvedValue({})
    internals._config = { server: { version: 5, publish_enabled: true } }
    internals._jsonRpcAdapter = { executeOutgoingRpcCommand: execute }
    await client.sendMessage(['5', 7] as unknown as number[], 'im', 'cmd', {})
    expect(execute.mock.calls[0]![1].userList).toEqual([5, 7])
    await expect(client.sendMessage('5' as unknown as number[], 'im', 'cmd', {})).rejects.toBeInstanceOf(TypeError)
    await expect(client.sendMessage(['abc', 0] as unknown as number[], 'im', 'cmd', {})).rejects.toBeInstanceOf(TypeError)
  })

  it('после переподключения подписка на статус уходит с числовым userId', () => {
    const { internals } = createClient()
    const execute = vi.fn().mockResolvedValue({})
    internals._jsonRpcAdapter = { executeOutgoingRpcCommand: execute }
    internals._userStatusCallbacks = { 42: [() => {}] }
    internals.restoreUserStatusSubscription()
    expect(execute).toHaveBeenCalledWith(expect.anything(), { userId: 42 })
  })

  it('pull.watch.extend: снимаются только теги с false в ответе { tag: bool }', async () => {
    vi.useFakeTimers()
    try {
      const { internals } = createClient()
      internals._watchTagsQueue = new Map([['A', true], ['B', true]])
      const make = vi.fn().mockResolvedValue({ getData: () => ({ result: { A: true, B: false } }) })
      internals._restClient = { actions: { v2: { call: { make } } } }
      internals.updateWatch(true)
      await vi.advanceTimersByTimeAsync(6_000)
      expect(make).toHaveBeenCalledWith(expect.objectContaining({ method: 'pull.watch.extend', params: { tags: ['A', 'B'] } }))
      expect([...internals._watchTagsQueue.keys()]).toEqual(['A'])
      internals._disposed = true
    } finally {
      vi.useRealTimers()
    }
  })

  it('AUTHORIZE_ERROR при загрузке конфига доходит до подписчика событием Error', async () => {
    const { client, internals } = createClient()
    const seen: unknown[] = []
    client.subscribe({ type: SubscriptionType.Error, callback: (data: unknown) => seen.push(data) })
    internals.disconnect = () => {}
    internals.loadConfig = () => Promise.reject(Object.assign(new Error('denied'), { code: 'AUTHORIZE_ERROR' }))
    client.restart()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(seen).toEqual([{ error: 'AUTHORIZE_ERROR' }])
    internals._disposed = true
  })

  it('статистика сообщений: имена __proto__ и constructor не трогают Object.prototype', () => {
    const { internals } = createClient()
    internals.addMessageToStat({ module_id: '__proto__', command: 'polluted' })
    internals.addMessageToStat({ module_id: 'constructor', command: '__proto__' })
    internals.addMessageToStat({ module_id: 'im', command: 'message' })
    internals.addMessageToStat({ module_id: 'im', command: 'message' })
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(internals._session.history.im.message).toBe(2)
    expect(internals._session.messageCount).toBe(4)
  })

  it('событие online без времени сервера не доставляется, со свежим временем — доставляется', () => {
    const { client, internals } = createClient()
    const seen: unknown[] = []
    client.subscribe({ type: SubscriptionType.Online, callback: (data: unknown) => seen.push(data) })
    internals.handleIncomingEvents([{ mid: 'm1', text: { module_id: 'online', command: 'userStatus', params: { a: 1 }, extra: {} } }])
    expect(seen).toHaveLength(0)
    internals.handleIncomingEvents([{ mid: 'm2', text: { module_id: 'online', command: 'userStatus', params: { a: 1 }, extra: { server_time_ago: 3 } } }])
    expect(seen).toHaveLength(1)
  })

  it('флаг websocket_enabled без значения — WebSocket выключен', () => {
    const { client, internals } = createClient()
    internals._config = { server: {} }
    expect(client.isWebSocketEnabled()).toBe(false)
  })
})
