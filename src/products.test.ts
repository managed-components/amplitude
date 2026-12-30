import { expect, it } from 'vitest'
import { setup } from './test-utils'

// Product aggregation regression cases for https://github.com/managed-components/amplitude/issues/31
// https://developers.cloudflare.com/zaraz/web-api/ecommerce/#list-of-supported-parameters
// https://amplitude.com/docs/apis/analytics/http-v2#event-array-keys
it.each([{}, { products: [] }])(
  'sends a cancellation without line items for %j',
  async fields => {
    const { emit, events } = await setup()
    const order = { order_id: 'order-1', reason: 'cancelled', ...fields }
    await emit('ecommerce', { ecommerce: order }, 'Order Cancelled')

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      event_type: 'Order Cancelled',
      event_properties: order,
    })
    for (const key of ['productId', 'quantity', 'revenue', 'revenueType']) {
      expect(events[0]).not.toHaveProperty(key)
      expect(events[0].event_properties).not.toHaveProperty(key)
    }
  }
)

it('reports a completed order with an amount and no products', async () => {
  const { emit, events } = await setup()
  await emit('ecommerce', { order_id: 'order-1', total: 5 }, 'Order Completed')

  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({
    event_type: 'Order Completed',
    event_properties: { order_id: 'order-1', total: 5 },
    revenue: 5,
    revenueType: 'Purchase',
  })
  expect(events[0]).not.toHaveProperty('productId')
  expect(events[0]).not.toHaveProperty('quantity')
})

it('aggregates unpriced products and preserves explicit product fields', async () => {
  const { emit, events } = await setup()
  const order = {
    total: 30,
    products: [
      { product_id: 'first', quantity: 2 },
      { product_id: 'second', quantity: 1 },
    ],
  }
  const supplied = { productId: 'bundle', quantity: 1 }
  await emit('ecommerce', order, 'Order Completed')
  await emit(
    'ecommerce',
    { ecommerce: { ...order, ...supplied } },
    'Order Completed'
  )

  expect(events).toHaveLength(2)
  expect(events[0]).toMatchObject({ productId: 'first,second', quantity: 3 })
  expect(events[1]).toMatchObject(supplied)
})
