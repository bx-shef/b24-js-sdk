import { describe, expect, it, vi } from 'vitest'
import { CallListV3 } from '../../../packages/jssdk/src/core/actions/v3/call-list'
import type { ActionCallStageListV3 } from '../../../packages/jssdk/src/core/actions/v3/call-list'
import { FetchListV3 } from '../../../packages/jssdk/src/core/actions/v3/fetch-list'
import type { ActionCallV3 } from '../../../packages/jssdk/src/core/actions/v3/call'

const stages = [
  { stageId: 'NEW', sort: 10 },
  { stageId: 'ZEBRA', sort: 20 },
  { stageId: 'ALPHA', sort: 30 },
  { stageId: 'WON', sort: 40 },
  { stageId: 'LOST', sort: 50 }
]
const params = { filter: ['categoryId', '=', 0], order: { stageId: 'ASC' }, select: ['stageId'] } satisfies ActionCallStageListV3['params']
const logger = {} as never

function makeFixture(serverLimit = 100) {
  const make = vi.fn(async ({ params }: ActionCallV3) => {
    const pagination = params?.['pagination'] as { offset: number, limit: number }
    return {
      isSuccess: true,
      getData: () => ({ result: { items: stages.slice(pagination.offset, pagination.offset + Math.min(pagination.limit, serverLimit)) } })
    }
  })
  return { make, b24: { actions: { v3: { call: { make } } } } as never }
}

describe.each(['crm.deal.category.stage.list', 'crm.smartprocess1038.category.stage.list'] as const)('%s', (method) => {
  const options = { method, params, customKeyForResult: 'items', limit: 2, requestId: 'test-stages' }
  const expectedRequests = [0, 2, 4, 5].map(offset => ({
    method,
    requestId: 'test-stages',
    params: { filter: ['categoryId', '=', 0], pagination: { limit: 2, offset } }
  }))

  it('callList returns all stages in server order and reports progress', async () => {
    const { make, b24 } = makeFixture(2)
    const progress = vi.fn()
    const result = await new CallListV3(b24, logger).make({ ...options, progress })
    expect(result.isSuccess).toBe(true)
    expect(result.getData()).toEqual(stages)
    expect(make.mock.calls.map(([request]) => request)).toEqual(expectedRequests)
    expect(progress.mock.calls.flat()).toEqual([{ pages: 1, rows: 2 }, { pages: 2, rows: 4 }, { pages: 3, rows: 5 }])
  })

  it('fetchList yields consecutive pages in server order', async () => {
    const { make, b24 } = makeFixture()
    const pages = []
    for await (const page of new FetchListV3(b24, logger).make(options)) {
      pages.push(page)
    }
    expect(pages).toEqual([stages.slice(0, 2), stages.slice(2, 4), stages.slice(4)])
    expect(make.mock.calls.map(([request]) => request)).toEqual(expectedRequests)
  })

  it('callList returns partial results with the page ceiling error', async () => {
    const { make, b24 } = makeFixture()
    const result = await new CallListV3(b24, logger).make({ ...options, maxPages: 1 })
    expect(result.isSuccess).toBe(false)
    expect(result.getData()).toEqual(stages.slice(0, 2))
    expect([...result.errors.values()][0]).toMatchObject({ code: 'JSSDK_ACTION_MAX_PAGES_EXCEEDED' })
    expect(make).toHaveBeenCalledTimes(1)
  })

  it('reads to the end when the portal caps the page size', async () => {
    const { make, b24 } = makeFixture(2)
    const result = await new CallListV3(b24, logger).make({ ...options, limit: 3 })
    expect(result.getData()).toEqual(stages)
    expect(make.mock.calls.map(([{ params }]) => params?.['pagination'])).toEqual(
      [0, 2, 4, 5].map(offset => ({ limit: 3, offset }))
    )
  })

  it('rejects an out-of-range limit before sending a request', async () => {
    const { make, b24 } = makeFixture()
    await expect(new CallListV3(b24, logger).make({ ...options, limit: 101 }))
      .rejects.toMatchObject({ code: 'JSSDK_ACTION_V3_STAGE_LIST_LIMIT' })
    expect(make).not.toHaveBeenCalled()
  })

  it('detects a repeated stage before publishing the overlapping page', async () => {
    const { make, b24 } = makeFixture()
    make.mockResolvedValue({
      isSuccess: true,
      getData: () => ({ result: { items: stages.slice(0, 2) } })
    })
    const pages = new FetchListV3(b24, logger).make(options)
    await expect(pages.next()).resolves.toMatchObject({ value: stages.slice(0, 2) })
    await expect(pages.next()).rejects.toMatchObject({ code: 'JSSDK_ACTION_V3_STAGE_LIST_DUPLICATE' })
    expect(make).toHaveBeenCalledTimes(2)
  })

  it('rejects a non-array response bucket', async () => {
    const { b24 } = makeFixture()
    const pages = new FetchListV3(b24, logger).make({ ...options, customKeyForResult: 'unknown' })
    await expect(pages.next()).rejects.toMatchObject({ code: 'JSSDK_ACTION_V3_STAGE_LIST_RESULT' })
  })
})

it('rejects the flat stage filter for regular keyset lists', async () => {
  const { make, b24 } = makeFixture()
  await expect(new CallListV3(b24, logger).make({
    method: 'tasks.task.list',
    params: { filter: params.filter } as never,
    customKeyForResult: 'items'
  })).rejects.toMatchObject({ code: 'JSSDK_ACTION_V3_LIST_FILTER_NOT_ARRAY' })
  expect(make).not.toHaveBeenCalled()
})
