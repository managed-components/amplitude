import { describe, expect, it } from 'vitest'
import { setup } from './test-utils'

describe('Ecommerce user identity', () => {
  it('uses the nested ID only when the top-level ID is absent', async () => {
    const { emit, events } = await setup()
    const ecommerce = { user_id: 'nested', products: [] }
    await emit('ecommerce', { ecommerce }, 'Checkout Started')
    await emit('ecommerce', { ecommerce, user_id: 'direct' }, 'Order Completed')
    await emit('ecommerce', { products: [] }, 'Order Completed')
    expect(events[0]).toMatchObject({
      user_id: 'nested',
      user_properties: { id: 'nested' },
    })
    expect(events[1]).toMatchObject({
      user_id: 'direct',
      user_properties: { id: 'direct' },
    })
    expect(events[2]).not.toHaveProperty('user_id')
  })
})
