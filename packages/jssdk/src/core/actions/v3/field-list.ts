import type { ActionFieldListV3, FieldListResultV3 } from '../../../types/field-list'
import type { AjaxResult } from '../../http/ajax-result'
import { SdkError } from '../../sdk-error'
import { AbstractAction } from '../abstract-action'

/** Read descriptor metadata in one v3 call, preserving the REST response and errors. */
export class FieldListV3 extends AbstractAction {
  async make(options: ActionFieldListV3): Promise<AjaxResult<FieldListResultV3>> {
    const { method, select, requestId, signal } = options
    if (typeof method !== 'string' || !/^\w+(?:\.\w+)*\.field\.list$/.test(method)) {
      throw new SdkError({ code: 'JSSDK_FIELD_LIST_METHOD', description: 'Specify a *.field.list method.', status: 400 })
    }
    return this._b24.actions.v3.call.make<FieldListResultV3>({
      method,
      params: select === undefined ? {} : { select: [...select] },
      requestId,
      signal
    })
  }
}
