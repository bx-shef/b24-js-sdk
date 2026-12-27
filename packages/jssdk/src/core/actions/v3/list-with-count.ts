import type { TypeCallParams, TypeFilterV3 } from '../../../types/http'
import { Result } from '../../result'
import { SdkError } from '../../sdk-error'
import { AbstractAction } from '../abstract-action'

// Only the item methods documented in crm-entity-aggregate-rest-v3 have this constraint.
const CRM_ITEM_LIST = /^crm\.(?:deal|lead|contact|company|contractorcontact|documentcontact|contractorcompany|quote|smartinvoice|mycompany|smartprocess[1-9]\d*)\.list$/

type ListWithCountOptions = {
  method: string
  filter?: TypeFilterV3
  select?: string[]
  /** Applies only to the page, never to the aggregate. */
  order?: TypeCallParams['order']
  /** Cancel the entire batch request. */
  signal?: AbortSignal
  limit?: number
  offset?: number
  customKeyForResult?: string
  countField?: string
  requestId?: string
}

/** Read one page and the matching aggregate count in one named v3 batch. */
export class ListWithCountV3 extends AbstractAction {
  async make<T = unknown>(options: ListWithCountOptions): Promise<Result<{ items: T[], count: string }>> {
    const { method, filter, select, limit, offset, countField = 'id', customKeyForResult = 'items', requestId } = options
    if (CRM_ITEM_LIST.test(method) && countField !== 'id') {
      throw new SdkError({ code: 'JSSDK_LIST_WITH_COUNT_OPTIONS', description: 'CRM aggregate supports only count(id).', status: 400 })
    }
    if (!method.endsWith('.list') || !countField || !customKeyForResult) {
      throw new SdkError({ code: 'JSSDK_LIST_WITH_COUNT_OPTIONS', description: 'Specify a list method, a rows key and a count field.', status: 400 })
    }
    const listParams: TypeCallParams = { filter, select }
    if (options.order !== undefined) {
      listParams.order = options.order
    }
    if (limit !== undefined || offset !== undefined) {
      listParams.pagination = { limit, offset }
    }
    // The aggregate endpoint uses a function-to-fields map in the select slot.
    // TypeCallParams models the select slot of list endpoints as string[].
    const aggregateParams = { filter, select: { count: [countField] } } as unknown as TypeCallParams
    const batch = await this._b24.actions.v3.batch.make<Record<string, unknown>>({
      calls: {
        list: { method, params: listParams },
        count: { method: method.slice(0, -5) + '.aggregate', params: aggregateParams }
      },
      options: { returnAjaxResult: true, requestId, signal: options.signal }
    })
    const result = new Result<{ items: T[], count: string }>()
    const parts = batch.getData()
    for (const response of [batch, parts?.['list'], parts?.['count']]) {
      if (response && !response.isSuccess) {
        for (const [key, error] of response.errors) result.addError(error, key)
        return result
      }
    }
    const items = parts?.['list']?.getData()?.result?.[customKeyForResult]
    const aggregate = parts?.['count']?.getData()?.result
    const buckets = aggregate?.['result'] ?? aggregate
    const countBucket = buckets && typeof buckets === 'object' && 'count' in buckets ? buckets.count : undefined
    const value = countBucket && typeof countBucket === 'object' && Object.hasOwn(countBucket, countField)
      ? (countBucket as Record<string, unknown>)[countField]
      : undefined
    const count = typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? String(value) : value
    if (!Array.isArray(items) || typeof count !== 'string' || !/^\d+$/.test(count)) {
      return Result.fail(new SdkError({ code: 'JSSDK_LIST_WITH_COUNT_RESPONSE', description: 'The batch response lacks a rows array or a decimal count.', status: 502 }))
    }
    return result.setData({ items, count })
  }
}
