import { expect, it } from 'vitest'
import { setup } from './test-utils'

it('uses the ecommerce user ID when the top-level ID is missing', async () => {
  const { emit, events } = await setup()
  const ecommerce = { user_id: 'nested', products: [] }

  await emit('ecommerce', { ecommerce }, 'Checkout Started')
  await emit('ecommerce', { ecommerce, user_id: 'direct' }, 'Order Completed')
  await emit('ecommerce', { ecommerce: { products: [] } }, 'Checkout Started')

  expect(events[0]).toMatchObject({
    user_id: 'nested',
    user_properties: { id: 'nested' },
  })
  expect(events[1].user_id).toBe('direct')
  expect(events[2]).not.toHaveProperty('user_id')
})
