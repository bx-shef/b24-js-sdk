import { ApiVersion, type TypeB24 } from '../../types/b24'
import type { AjaxResult } from '../http/ajax-result'
import type { ActionCallV2 } from './v2/call'
import type { ActionCallV3 } from './v3/call'
import { SdkError } from '../sdk-error'
import { checkCancelled } from '../http/call-control'
import { AjaxError } from '../http/ajax-error'

/** Both requests are supplied by the caller, including any parameter conversion. */
type AutoCallOptions = ActionCallV3 & { v2Fallback?: ActionCallV2 }

export class AutoCall {
  constructor(private readonly b24: TypeB24) {}

  /** Try v3 first. Only an explicit missing-method response permits a v2 request. */
  async make<T = unknown>(options: AutoCallOptions): Promise<AjaxResult<T>> {
    const { v2Fallback, ...v3 } = options
    const result = await this.b24.getHttpClient(ApiVersion.v3).call<T>(v3.method, v3.params ?? {}, v3.requestId, {
      retry: false, idempotencyKey: v3.idempotencyKey, timeout: v3.timeout, signal: v3.signal
    })
    if (!v2Fallback || result.isSuccess || v3.idempotencyKey !== undefined) {
      return result
    }

    const status = result.getStatus()
    const errors = [...result.getErrors()]
    const error = errors[0]
    if ((status !== 200 && status !== 400 && status !== 404)
      || errors.length !== 1 || !(error instanceof AjaxError) || !error.isV3Envelope || error.hasConflictingResult
      || error.code !== 'BITRIX_REST_V3_EXCEPTION_METHODNOTFOUNDEXCEPTION') {
      return result
    }
    const { signal: shared } = v3
    const { signal: local } = v2Fallback
    checkCancelled(shared)
    checkCancelled(local)
    const send = (signal?: AbortSignal) => this.b24.getHttpClient(ApiVersion.v2).call<T>(
      v2Fallback.method, v2Fallback.params ?? {}, v2Fallback.requestId ?? v3.requestId,
      { retry: false, signal, timeout: v2Fallback.timeout ?? v3.timeout }
    )
    if (!shared || !local || shared === local) return send(shared ?? local)
    // An earlier listener can suppress a manually forwarded abort event.
    if (typeof AbortSignal.any !== 'function') {
      throw new SdkError({
        code: 'JSSDK_CALL_SIGNAL_COMPOSITION_UNSUPPORTED', status: 400,
        description: 'Two distinct signals require AbortSignal.any. Use one shared signal.'
      })
    }
    return send(AbortSignal.any([shared, local]))
  }
}
