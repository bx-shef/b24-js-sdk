import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MessageManager, PlacementManager } from '../../../packages/jssdk/src'
import * as textCore from '../../../packages/jssdk/src/tools/text-core'

const origin = 'https://portal.example.test'
const postMessage = vi.fn()
let messageManager: MessageManager
let placement: PlacementManager

function key(index = 0): string {
  return String(postMessage.mock.calls[index]?.[0]).split(':').at(-2)!
}

function reply(id: string, payload: unknown, from = origin) {
  messageManager._runCallback({ origin: from, data: id + ':' + JSON.stringify(payload) } as MessageEvent)
}

beforeEach(() => {
  vi.useFakeTimers()
  postMessage.mockReset()
  vi.stubGlobal('window', {
    setTimeout: globalThis.setTimeout,
    removeEventListener: vi.fn()
  })
  vi.stubGlobal('parent', { postMessage })
  messageManager = new MessageManager({ getTargetOrigin: () => origin, getAppSid: () => 'app' } as never)
  placement = new PlacementManager(messageManager)
})

afterEach(() => {
  messageManager.unsubscribe()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('portal placement dialogues', () => {
  it.each(['ok', 'close'])('reports show and waits for %s, then ignores late replies', async (result) => {
    const onShow = vi.fn()
    const signal = new AbortController().signal
    const remove = vi.spyOn(signal, 'removeEventListener')
    const pending = placement.showAlert({ message: 'Saved:\nDeal', title: 'Status' }, { onShow, signal })
    const terminal = vi.fn()
    void pending.then(terminal)
    const id = key()
    expect(postMessage).toHaveBeenCalledWith('showAlert:' + JSON.stringify({ message: 'Saved:\nDeal', title: 'Status' }) + ':' + id + ':app', origin)
    reply(id, { result: 'show' }, 'https://other.example.test')
    expect(onShow).not.toHaveBeenCalled()
    reply(id, { result: 'show' })
    reply(id, { result: 'show' })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(onShow).toHaveBeenCalledOnce()
    expect(terminal).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
    reply(id, { result })
    await expect(pending).resolves.toEqual({ result })
    expect(remove).toHaveBeenCalledOnce()
    reply(id, { result: 'show' })
    expect(onShow).toHaveBeenCalledOnce()
  })

  it('correlates concurrent alerts and acknowledges notifications without waiting for hiding', async () => {
    const first = placement.showAlert({ message: 'First' })
    const second = placement.showAlert({ message: 'Second' })
    const notification = placement.showNotification({ message: 'Saved', autoHideDelay: 3 })
    expect(postMessage).toHaveBeenNthCalledWith(3, 'showNotification:{"message":"Saved","autoHideDelay":3}:' + key(2) + ':app', origin)
    reply(key(1), { result: 'show' })
    reply(key(2), { result: 'show' })
    reply(key(0), { result: 'show' })
    reply(key(0), { result: 'ok' })
    reply(key(1), { result: 'close' })
    await expect(Promise.all([first, second, notification])).resolves.toEqual([
      { result: 'ok' }, { result: 'close' }, { result: 'show' }
    ])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('returns a typed portal refusal without running onShow', async () => {
    const onShow = vi.fn()
    const pending = placement.showAlert({ message: '' }, { onShow })
    const notification = placement.showNotification({ message: '' })
    const refusal = { result: 'error', errorCode: 'INVALID_PARAMS' }
    reply(key(), refusal)
    reply(key(1), refusal)
    await expect(pending).resolves.toEqual(refusal)
    await expect(notification).resolves.toEqual(refusal)
    expect(onShow).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('rejects a malformed reply and a missing initial acknowledgement', async () => {
    const malformed = placement.showAlert({ message: 'Saved' })
    reply(key(), { result: 'ok' })
    await expect(malformed).rejects.toMatchObject({ code: 'JSSDK_FRAME_BAD_PAYLOAD' })
    const missing = placement.showNotification({ message: 'Saved' })
    const assertion = expect(missing).rejects.toMatchObject({ code: 'JSSDK_FRAME_NO_RESPONSE' })
    await vi.advanceTimersByTimeAsync(5_000)
    await assertion
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not register callbacks or timers if the request cannot be serialized', async () => {
    const cyclic: Record<string, unknown> = {}
    cyclic['cycle'] = cyclic
    const controller = new AbortController()
    const add = vi.spyOn(controller.signal, 'addEventListener')
    const onShow = vi.fn()
    vi.spyOn(textCore, 'getUniqId').mockReturnValueOnce('invalid-request')
    await expect(placement.showAlert({ message: cyclic as unknown as string }, { signal: controller.signal, onShow }))
      .rejects.toBeInstanceOf(TypeError)
    reply('invalid-request', { result: 'show' })
    expect(onShow).not.toHaveBeenCalled()
    expect(add).not.toHaveBeenCalled()
    expect(postMessage).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ignores legacy completion options on a multi-reply request', async () => {
    const legacy = vi.fn()
    const pending = messageManager.sendUntil('showAlert', { isSafely: true, safelyTime: 1, callBack: legacy } as never,
      value => ({ done: true, value }))
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    reply(key(), { result: 'show' })
    await expect(pending).resolves.toEqual({ result: 'show' })
    reply(key(), { result: 'ok' })
    expect(legacy).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cleans up abort and teardown before or after show', async () => {
    const controller = new AbortController()
    const remove = vi.spyOn(controller.signal, 'removeEventListener')
    const onShow = vi.fn()
    const alert = placement.showAlert({ message: 'Saved' }, { onShow, signal: controller.signal })
    reply(key(), { result: 'show' })
    controller.abort()
    await expect(alert).rejects.toMatchObject({ code: 'JSSDK_FRAME_ABORTED' })
    await expect(placement.showNotification({ message: 'Aborted' }, { signal: controller.signal }))
      .rejects.toMatchObject({ code: 'JSSDK_FRAME_ABORTED' })
    expect(postMessage).toHaveBeenCalledOnce()
    expect(remove).toHaveBeenCalledOnce()
    reply(key(), { result: 'show' })
    expect(onShow).toHaveBeenCalledOnce()

    const pending = placement.showNotification({ message: 'Saved' })
    const shown = placement.showAlert({ message: 'Already shown' })
    reply(key(2), { result: 'show' })
    messageManager.unsubscribe()
    await expect(pending).rejects.toMatchObject({ code: 'JSSDK_FRAME_DISPOSED' })
    await expect(shown).rejects.toMatchObject({ code: 'JSSDK_FRAME_DISPOSED' })
    expect(vi.getTimerCount()).toBe(0)
  })
})
