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

  const products = [{ product_id: 42, quantity: '2' }]
  await emit('ecommerce', { products, total: 5 }, 'Order Completed')
  expect(events[2]).toMatchObject({ productId: '42', quantity: 2 })
})

// https://developers.cloudflare.com/zaraz/web-api/ecommerce/#product-list-viewed
it('keeps a product list without quantities free of invented totals', async () => {
  const { emit, events } = await setup()
  const products = [{ product_id: 'first' }, { product_id: 'second' }]
  await emit('ecommerce', { products }, 'Product List Viewed')

  expect(events[0].event_properties).toMatchObject({
    products,
    productId: 'first,second',
  })
  expect(events[0]).not.toHaveProperty('quantity')
  expect(events[0].event_properties).not.toHaveProperty('quantity')
})

it('aggregates only fields supplied for every product', async () => {
  const { emit, events } = await setup()
  const products = [
    { sku: 'first', quantity: 2 },
    { sku: 'second', quantity: 1 },
  ]
  await emit(
    'ecommerce',
    { ecommerce: { products, total: 5 } },
    'Order Completed'
  )
  expect(events[0]).toMatchObject({
    quantity: 3,
    revenue: 5,
    event_properties: { products, quantity: 3 },
  })
  expect(events[0]).not.toHaveProperty('productId')
  expect(events[0].event_properties).not.toHaveProperty('productId')

  const mixed = [
    { product_id: 'first', quantity: 1 },
    { sku: 'second', quantity: 2.5 },
  ]
  await emit('ecommerce', { products: mixed, total: 10 }, 'Order Completed')
  expect(events[1].event_properties).toMatchObject({ products: mixed })
  for (const key of ['productId', 'quantity']) {
    expect(events[1]).not.toHaveProperty(key)
    expect(events[1].event_properties).not.toHaveProperty(key)
  }
})

// https://github.com/managed-components/amplitude/issues/21
// https://github.com/managed-components/amplitude/issues/30
it('applies the same revenue rules to orders without line items', async () => {
  const { emit, events } = await setup()
  await emit('ecommerce', { value: 30 }, 'Checkout Started')
  await emit('ecommerce', { value: 30 }, 'Order Cancelled')
  await emit('ecommerce', { value: 5 }, 'Order Refunded')
  expect(events).toHaveLength(3)
  for (const event of events.slice(0, 2)) {
    expect(event).not.toHaveProperty('revenue')
    expect(event.event_properties).not.toHaveProperty('revenue')
    expect(event.event_properties).toMatchObject({ value: 30 })
  }
  expect(events[2]).toMatchObject({
    revenue: -5,
    revenueType: 'Refund',
    event_properties: { value: 5, revenue: -5 },
  })
})

// https://amplitude.com/docs/apis/analytics/http-v2#event-array-keys
it('keeps the original quantity and promotes only whole numbers', async () => {
  const { emit, events } = await setup()
  for (const quantity of [2.5, '2', 0]) {
    await emit('ecommerce', { quantity }, 'Product Added')
  }
  expect(events[0].event_properties).toMatchObject({ quantity: 2.5 })
  expect(events[0]).not.toHaveProperty('quantity')
  expect(events[1]).toMatchObject({
    quantity: 2,
    event_properties: { quantity: '2' },
  })
  expect(events[2]).toMatchObject({ quantity: 0 })
})
