import type { TypeB24 } from '../../../types/b24'
import type { TypeCallParamsV3, TypeStageListFilterV3 } from '../../../types/http'
import type { WalkBoundsOptions } from '../_walk-bounds'
import { assertNotAborted, maxPagesExceededError, resolveMaxPages } from '../_walk-bounds'
import { KeysetPaginationError } from './_keyset-paginate'
import { SdkError } from '../../sdk-error'

export function isCategoryStageList(method: string): boolean {
  return /^crm\.(?:deal|smartprocess\d+)\.category\.stage\.list$/.test(method)
}

export type ActionStageListV3 = WalkBoundsOptions & {
  method: 'crm.deal.category.stage.list' | `crm.smartprocess${number}.category.stage.list`
  params: Omit<TypeCallParamsV3, 'filter' | 'pagination' | 'order'> & { filter: TypeStageListFilterV3 }
  customKeyForResult: string
  limit?: number
  requestId?: string
}

export async function* paginateCategoryStages<T>(
  b24: TypeB24,
  options: Omit<ActionStageListV3, 'method' | 'params'> & {
    method: string
    params?: TypeCallParamsV3 | ActionStageListV3['params']
  },
  action: string
): AsyncGenerator<T[]> {
  const { method, requestId, signal, customKeyForResult } = options
  const limit = options.limit ?? 50
  const maxPages = resolveMaxPages(action, options.maxPages)
  const { order: _order, select: _select, ...params } = options.params ?? {}
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new SdkError({
      code: 'JSSDK_ACTION_V3_STAGE_LIST_LIMIT',
      description: `${action}: CRM category stage lists require an integer limit between 1 and 100.`,
      status: 400
    })
  }

  const seenStageIds = new Set<string>()
  let offset = 0

  for (let page = 1; page <= maxPages; page++) {
    assertNotAborted(signal, action, method)
    const response = await b24.actions.v3.call.make<Record<string, unknown>>({
      method,
      params: { ...params, pagination: { offset, limit } } as TypeCallParamsV3,
      requestId
    })

    if (!response.isSuccess) {
      throw new KeysetPaginationError(response.errors, response.getErrorMessages())
    }

    const rows = response.getData()?.result?.[customKeyForResult]
    if (!Array.isArray(rows)) {
      throw new SdkError({
        code: 'JSSDK_ACTION_V3_STAGE_LIST_RESULT',
        description: `${action}: CRM category stage list response did not contain an array. Use customKeyForResult: 'items'.`,
        status: 500
      })
    }
    if (rows.length === 0) {
      return
    }

    for (const row of rows) {
      const stageId: unknown = row?.stageId
      if (typeof stageId !== 'string' || stageId.length === 0) {
        throw new SdkError({
          code: 'JSSDK_ACTION_V3_STAGE_LIST_RESULT',
          description: `${action}: CRM category stage list returned a row without a stageId.`,
          status: 500
        })
      }
      if (seenStageIds.has(stageId)) {
        throw new SdkError({
          code: 'JSSDK_ACTION_V3_STAGE_LIST_DUPLICATE',
          description: `${action}: CRM category stage list returned the same stage more than once during offset pagination.`,
          status: 500
        })
      }
      seenStageIds.add(stageId)
    }

    const count = rows.length
    yield rows as T[]
    assertNotAborted(signal, action, method)

    // Advance by the actual count. The portal may deliver fewer rows than requested.
    offset += count
  }

  throw maxPagesExceededError(action, method, maxPages)
}
