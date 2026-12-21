import { describe, expect, it } from 'vitest'
import { setup } from './test-utils'

describe('Ecommerce revenue', () => {
  it.each([
    { value: 30 },
    { total: 30 },
    { revenue: 25, value: 30, revenueType: 'Purchase' },
  ])('keeps checkout amounts in event properties only (%j)', async amounts => {
    const { emit, events } = await setup()
    const ecommerce = { products: [], ...amounts }
    await emit('ecommerce', { ecommerce }, 'Checkout Started')
    expect(events[0].event_properties).toMatchObject(amounts)
    expect(events[0]).not.toHaveProperty('revenue')
    expect(events[0]).not.toHaveProperty('revenueType')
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
      const products = [{ product_id: 'shirt', quantity: 2 }]
      await emit('ecommerce', { products, ...amounts }, 'Order Completed')
      expect(events[0]).toMatchObject({
        revenue: expected,
        revenueType: 'Purchase',
        productId: 'shirt',
        quantity: 2,
        event_properties: amounts,
      })
    }
  )

  it.each([10, -10])(
    'reports a partial refund of %s once as negative revenue',
    async revenue => {
      const { emit, events } = await setup()
      await emit('ecommerce', { revenue, products: [] }, 'Order Refunded')
      expect(events[0]).toMatchObject({
        revenue: -10,
        revenueType: 'Refund',
        event_properties: { revenue },
      })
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
})
