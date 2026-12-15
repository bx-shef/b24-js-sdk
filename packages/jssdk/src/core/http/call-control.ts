import { SdkError } from '../sdk-error'

export function checkCancelled(signal?: { readonly aborted: boolean }): void {
  if (signal?.aborted) throw new SdkError({ code: 'JSSDK_CALL_ABORTED', status: 499, description: 'Call aborted.' })
}

/** A caller can stop waiting even when a shared refresh or a custom adapter is still pending. */
export async function controlledCall<T>(
  timeout: number | undefined,
  signal: AbortSignal | undefined,
  run: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  if (timeout !== undefined && (!Number.isInteger(timeout) || timeout <= 0 || timeout > 2147483647)) {
    throw new SdkError({ code: 'JSSDK_CALL_INVALID_TIMEOUT', status: 400, description: 'Invalid call timeout.' })
  }
  checkCancelled(signal)
  // A listener on the source signal can stop event propagation. A dependent
  // signal still aborts. Do not forward its potentially sensitive reason.
  const source = signal && typeof AbortSignal.any === 'function' ? AbortSignal.any([signal]) : signal
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const cancel = () => controller.abort()
  let timedOut = false
  const stopped = new Promise<never>((_, reject) => {
    controller.signal.addEventListener('abort', () => {
      reject(timedOut
        ? new SdkError({ code: 'REQUEST_TIMEOUT', status: 408, description: 'Call deadline exceeded.' })
        : new SdkError({ code: 'JSSDK_CALL_ABORTED', status: 499, description: 'Call aborted.' }))
    }, { once: true })
  })
  source?.addEventListener('abort', cancel, { once: true })
  if (timeout !== undefined) {
    timer = setTimeout(() => {
      timedOut = true
      cancel()
    }, timeout)
  }
  try {
    return await Promise.race([stopped, run(controller.signal)])
  } finally {
    clearTimeout(timer)
    source?.removeEventListener('abort', cancel)
  }
}
