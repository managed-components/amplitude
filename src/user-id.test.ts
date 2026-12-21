import { expect, it } from 'vitest'
import { setup } from './test-utils'

it('preserves the supplied user ID across tracks and ecommerce events', async () => {
  const { emit, events } = await setup({ min_id_length: 10 })
  const user_id = ' 001 '
  await emit('event', { event_type: 'signup', user_id })
  await emit(
    'ecommerce',
    { user_id, ecommerce: { products: [] } },
    'Checkout Started'
  )
  for (const event of events) {
    expect(event).toMatchObject({ user_id, user_properties: { id: user_id } })
  }
})

it('serializes numeric IDs as strings', async () => {
  const { emit, events } = await setup()
  await emit('ecommerce', { user_id: 0, products: [] }, 'Order Completed')
  expect(events[0]).toMatchObject({
    user_id: '0',
    user_properties: { id: '0' },
  })
})

it('does not use order data to identify a visitor', async () => {
  const { emit, events } = await setup()
  const ecommerce = { user_id: 'order-value', products: [] }
  await emit('ecommerce', { ecommerce }, 'Checkout Started')
  await emit('ecommerce', { user_id: 'account', ecommerce }, 'Order Completed')
  expect(events[0]).not.toHaveProperty('user_id')
  expect(events[0].user_properties).not.toHaveProperty('id')
  expect(events[1]).toMatchObject({
    user_id: 'account',
    user_properties: { id: 'account' },
  })
})
