import { describe, expect, it } from 'vitest'
import { setup } from './test-utils'

describe('Ecommerce revenue', () => {
  const products = [{ product_id: 'shirt', price: 10, quantity: 2 }]
  const revenueFields = [
    'revenue',
    'revenueType',
    'price',
    'quantity',
    'productId',
    'currency',
  ]

  it.each([
    { value: 30 },
    { total: 30 },
    { revenue: 25, value: 30, revenueType: 'Purchase' },
  ])('keeps checkout amounts in event properties only (%j)', async amounts => {
    const { emit, events } = await setup()
    const ecommerce = {
      products,
      currency: 'USD',
      order_id: 'order-1',
      ...amounts,
    }
    await emit('ecommerce', { ecommerce }, 'Checkout Started')
    expect(events[0].event_properties).toMatchObject(ecommerce)
    for (const key of [...revenueFields, 'insert_id']) {
      expect(events[0]).not.toHaveProperty(key)
    }
  })

  it('accepts a funnel event without products', async () => {
    const { emit, events } = await setup()
    await emit('ecommerce', { value: 20 }, 'Product Viewed')
    expect(events[0]).toMatchObject({
      event_type: 'Product Viewed',
      event_properties: { value: 20 },
    })
    expect(events[0]).not.toHaveProperty('revenue')
  })

  it.each([
    [{ revenue: 25, total: 30 }, 25],
    [{ revenue: 0, total: 30 }, 0],
    [{ total: 0, value: 30 }, 0],
    [{ value: 30 }, 30],
  ])(
    'uses the first supplied transaction amount (%j)',
    async (amounts, expected) => {
      const { emit, events } = await setup()
      await emit('ecommerce', { products, ...amounts }, 'Order Completed')
      expect(events[0]).toMatchObject({
        revenue: expected,
        revenueType: 'Purchase',
        productId: 'shirt',
        quantity: 2,
        event_properties: amounts,
      })
      expect(events[0]).not.toHaveProperty('price')
    }
  )

  it('uses the completed order ID for deduplication and preserves the original currency', async () => {
    const { emit, events } = await setup()
    const ecommerce = {
      order_id: 'order-1',
      currency: 'eur',
      revenue: 20,
      total: 25,
      products,
    }
    await emit('ecommerce', { ecommerce }, 'Order Completed')
    await emit(
      'ecommerce',
      { ecommerce, insert_id: 'provided' },
      'Order Completed'
    )
    expect(events[0]).toMatchObject({
      revenue: 20,
      currency: 'EUR',
      insert_id: 'order-1',
      event_properties: ecommerce,
    })
    expect(events[1].insert_id).toBe('provided')
  })

  it.each(['Order Completed', 'Order Refunded'])(
    'keeps %s without an amount free of native revenue fields',
    async name => {
      const { emit, events } = await setup()
      const data = { products, currency: 'USD' }
      await emit('ecommerce', data, name)
      expect(events[0].event_properties).toMatchObject(data)
      for (const key of revenueFields) {
        expect(events[0]).not.toHaveProperty(key)
      }
    }
  )

  it('omits invalid currency and fractional quantities without truncating product data', async () => {
    const { emit, events } = await setup()
    const data = {
      total: 5,
      currency: 'dollars',
      products: [
        { product_id: 'bulk', quantity: 1.5 },
        { product_id: 'bulk-2', quantity: 0.5 },
      ],
    }
    await emit('ecommerce', data, 'Order Completed')
    expect(events[0].event_properties).toMatchObject(data)
    expect(events[0]).not.toHaveProperty('currency')
    expect(events[0]).not.toHaveProperty('quantity')
  })

  it.each([10, -10])(
    'reports a partial refund of %s once as negative revenue',
    async revenue => {
      const { emit, events } = await setup()
      await emit(
        'ecommerce',
        { revenue, order_id: 'order-1', currency: 'USD' },
        'Order Refunded'
      )
      expect(events[0]).toMatchObject({
        revenue: -10,
        revenueType: 'Refund',
        currency: 'USD',
        event_properties: { revenue },
      })
      expect(events[0]).not.toHaveProperty('insert_id')
    }
  )

  it('preserves explicit revenue on ordinary events', async () => {
    const { emit, events } = await setup()
    const event = {
      event_type: 'renewal',
      revenue: 10,
      revenueType: 'Recurring',
    }
    await emit('event', event)
    expect(events[0]).toMatchObject(event)
  })

  it('keeps product metadata in event properties on ordinary tracks without revenue', async () => {
    const { emit, events } = await setup()
    const event = {
      event_type: 'view',
      productId: 'shirt',
      revenueType: 'Purchase',
    }
    await emit('event', event)
    expect(events[0].event_properties).toMatchObject(event)
    expect(events[0]).not.toHaveProperty('productId')
    expect(events[0]).not.toHaveProperty('revenueType')
  })
})

it('keeps malformed product metadata from corrupting an order', async () => {
  const { emit, events } = await setup()
  const data = {
    order_id: {},
    revenue: 25,
    products: [null, { product_id: 'shirt', quantity: null }],
  }
  await emit('ecommerce', data, 'Order Completed')
  expect(events[0]).toMatchObject({ revenue: 25, productId: 'shirt' })
  expect(events[0]).not.toHaveProperty('insert_id')
  expect(events[0]).not.toHaveProperty('quantity')
})

it('preserves distinct explicit IDs for partial refunds of the same order', async () => {
  const { emit, events } = await setup()
  for (const insert_id of ['refund-1', 'refund-2']) {
    await emit(
      'ecommerce',
      { order_id: 'sale-1', insert_id, revenue: 5 },
      'Order Refunded'
    )
  }
  expect(events.map(e => e.insert_id)).toEqual(['refund-1', 'refund-2'])
})
