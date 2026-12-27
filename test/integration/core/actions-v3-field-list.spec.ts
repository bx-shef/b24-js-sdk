import { describe, expect, it } from 'vitest'
import { setupB24Tests } from '../../0_setup/hooks-integration-jssdk'

describe('core.actions.fieldList @apiV3', () => {
  const { getB24Client } = setupB24Tests()
  it('reads task metadata without fetching records', async () => {
    const result = await getB24Client().actions.v3.fieldList.make({
      method: 'tasks.task.field.list', select: ['name', 'sortable']
    })
    expect(result.isSuccess).toBe(true)
    expect(result.getData()?.result?.items.some(field => field.name === 'id')).toBe(true)
  })
})
