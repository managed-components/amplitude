import { expect, it } from 'vitest'
import { setup } from './test-utils'

// Refund regression cases for https://github.com/managed-components/amplitude/issues/30
// https://amplitude.com/docs/apis/analytics/http-v2#event-array-keys
const order = {
  order_id: 'order-1',
  refund_id: 'refund-1',
  currency: 'USD',
  products: [{ product_id: 'example', price: 30, quantity: 1 }],
}

it.each([
  [{ total: 30, value: 30 }, -30],
  [{ value: 5 }, -5],
  [{ revenue: 5, total: 30 }, -5],
  [{ revenue: -5, total: 30 }, -5],
  [{ revenue: 0, total: 30 }, 0],
  [{ total: 0, value: 30 }, 0],
])('reports signed refund revenue for %j', async (amounts, revenue) => {
  const { emit, events } = await setup()
  const fields = { ...order, ...amounts }
  await emit('ecommerce', { ecommerce: fields }, 'Order Refunded')

  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({
    revenue,
    revenueType: 'Refund',
    event_properties: { ...fields, revenue, revenueType: 'Refund' },
  })
})

it('omits refund revenue and its native type without an amount', async () => {
  const { emit, events } = await setup()
  await emit('ecommerce', order, 'Order Refunded')

  expect(events).toHaveLength(1)
  expect(events[0]).not.toHaveProperty('revenue')
  expect(events[0]).not.toHaveProperty('revenueType')
  expect(events[0].event_properties).not.toHaveProperty('revenue')
})

// Checkout regression from https://github.com/managed-components/amplitude/issues/21
// https://amplitude.com/docs/data/sources/instrument-checkout-funnel#checkout-event-spec
it('keeps a checkout quote out of native revenue', async () => {
  const { emit, events } = await setup()
  await emit(
    'ecommerce',
    { products: order.products, value: 30 },
    'Checkout Started'
  )

  expect(events[0].event_properties).toMatchObject({ value: 30 })
  expect(events[0]).not.toHaveProperty('revenue')
  expect(events[0]).not.toHaveProperty('revenueType')
})

it('only normalizes ecommerce refunds', async () => {
  const { emit, events } = await setup()
  await emit('ecommerce', { ...order, total: 30 }, 'Order Completed')
  await emit('event', {
    event_type: 'adjustment',
    revenueType: 'Refund',
    revenue: 5,
  })

  expect(events[0]).toMatchObject({ revenue: 30, revenueType: 'Purchase' })
  expect(events[1]).toMatchObject({ revenue: 5, revenueType: 'Refund' })
})
