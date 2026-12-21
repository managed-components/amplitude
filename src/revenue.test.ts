import { describe, expect, it } from 'vitest'
import { setup } from './test-utils'

describe('Ecommerce revenue', () => {
  const products = [{ product_id: 'shirt', price: 10, quantity: 2 }]

  it.each([
    ['Checkout Started', { value: 30 }],
    ['Checkout Started', { total: 30 }],
    ['Checkout Started', { revenue: 25, value: 30, revenueType: 'Purchase' }],
    ['Order Refunded', {}],
    ['Order Completed', { revenue: 'invalid' }],
  ])('keeps %s data in event properties only (%j)', async (name, fields) => {
    const { emit, events } = await setup()
    const ecommerce = {
      products,
      currency: 'USD',
      order_id: 'order-1',
      ...fields,
    }
    await emit('ecommerce', { ecommerce }, name)
    expect(events[0].event_properties).toMatchObject(ecommerce)
    for (const key of [
      'revenue',
      'revenueType',
      'price',
      'quantity',
      'productId',
      'currency',
      'insert_id',
    ]) {
      expect(events[0]).not.toHaveProperty(key)
    }
  })

  it.each([
    [{ revenue: 25, total: 30 }, 25],
    [{ revenue: 0, total: 30 }, 0],
    [{ total: 0, value: 30 }, 0],
    [{ value: 30 }, 30],
  ])(
    'reports the first supplied order amount (%j)',
    async (amounts, expected) => {
      const { emit, events } = await setup()
      const data = { products, currency: 'eur', ...amounts }
      await emit('ecommerce', data, 'Order Completed')
      expect(events[0]).toMatchObject({
        revenue: expected,
        revenueType: 'Purchase',
        currency: 'EUR',
        productId: 'shirt',
        quantity: 2,
        event_properties: data,
      })
      expect(events[0]).not.toHaveProperty('price')
    }
  )

  it('reserves the order ID for a completed sale with an amount', async () => {
    const { emit, events } = await setup()
    const order = { order_id: 'order-1' }
    await emit('ecommerce', order, 'Order Completed')
    await emit('ecommerce', { ...order, total: 30 }, 'Order Completed')
    await emit(
      'ecommerce',
      { ...order, total: 30, insert_id: 'custom' },
      'Order Completed'
    )
    expect(events.map(e => e.insert_id)).toEqual([
      undefined,
      'order-1',
      'custom',
    ])
  })

  it.each([10, -10])(
    'reports a partial refund of %s without reusing the purchase ID',
    async revenue => {
      const { emit, events } = await setup()
      const data = { revenue, order_id: 'order-1' }
      await emit('ecommerce', data, 'Order Refunded')
      await emit(
        'ecommerce',
        { ...data, insert_id: 'refund-1' },
        'Order Refunded'
      )
      expect(events[0]).toMatchObject({
        revenue: -10,
        revenueType: 'Refund',
        event_properties: data,
      })
      expect(events.map(e => e.insert_id)).toEqual([undefined, 'refund-1'])
    }
  )

  it('omits invalid currency and fractional quantities without truncating product data', async () => {
    const { emit, events } = await setup()
    const data = {
      total: 5,
      currency: 'dollars',
      products: [{ quantity: 1.5 }, { quantity: 0.5 }],
    }
    await emit('ecommerce', data, 'Order Completed')
    expect(events[0].event_properties).toMatchObject(data)
    expect(events[0]).not.toHaveProperty('currency')
    expect(events[0]).not.toHaveProperty('quantity')
  })

  it('preserves ordinary track mapping', async () => {
    const { emit, events } = await setup()
    const event = {
      event_type: 'renewal',
      revenue: 10,
      revenueType: 'Recurring',
    }
    await emit('event', { ...event, currency: 'USD' })
    await emit('event', { ...event, revenue: 0 })
    expect(events[0]).toMatchObject(event)
    expect(events[0]).not.toHaveProperty('currency')
    expect(events[1]).not.toHaveProperty('revenue')
  })
})
