import { expect, it } from 'vitest'
import { setup } from './test-utils'

const products = [
  { product_id: 'shirt', quantity: 2 },
  { product_id: 'cap', quantity: 1 },
]

it.each([
  ['Checkout Started', { value: 30 }],
  ['Checkout Started', { total: 30 }],
  ['Checkout Started', { revenue: 25, revenueType: 'Purchase' }],
  ['Order Refunded', {}],
])('keeps %s data in event properties only (%j)', async (name, fields) => {
  const { emit, events } = await setup()
  const ecommerce = Object.freeze({ products, currency: 'USD', ...fields })
  await emit('ecommerce', Object.freeze({ ecommerce, eu_data: true }), name)

  expect(events[0].event_type).toBe(name)
  expect(events[0].event_properties).toEqual({
    url: expect.any(String),
    ...ecommerce,
  })
  expect(events[0]).not.toHaveProperty('revenue')
  expect(events[0]).not.toHaveProperty('revenueType')
  expect(events[0]).not.toHaveProperty('productId')
  expect(events[0]).not.toHaveProperty('quantity')
  expect(events[0]).not.toHaveProperty('currency')
})

it.each([
  ['Order Completed', { revenue: 25, total: 30 }, 25, 'Purchase'],
  ['Order Completed', { revenue: 25, productId: 'bundle' }, 25, 'Purchase'],
  ['Order Completed', { revenue: 0, total: 30 }, 0, 'Purchase'],
  ['Order Completed', { total: 30, value: 25 }, 30, 'Purchase'],
  ['Order Refunded', { value: 10 }, -10, 'Refund'],
  ['Order Refunded', { revenue: 10 }, -10, 'Refund'],
  ['Order Refunded', { revenue: -10 }, -10, 'Refund'],
])('reports %s revenue for %j', async (name, amount, revenue, revenueType) => {
  const { emit, events } = await setup()
  const data = Object.freeze({ products, currency: 'usd', ...amount })
  await emit('ecommerce', data, name)

  expect(events[0]).toMatchObject({
    event_type: name,
    revenue,
    revenueType,
    currency: 'usd',
    productId: 'shirt,cap',
    quantity: 3,
  })
  expect(events[0].event_properties).toEqual({
    url: expect.any(String),
    ...data,
  })
})

it('preserves the transaction mapping on ordinary events', async () => {
  const { emit, events } = await setup()
  const event = {
    event_type: 'renewal',
    revenue: 10,
    revenueType: 'Recurring',
    productId: 'shirt',
    quantity: 2,
  }
  await emit(
    'event',
    Object.freeze({ ...event, currency: 'USD', eu_data: true })
  )
  await emit('event', { event_type: 'renewal', revenue: 0 })
  await emit('event', { event_type: 'renewal' })

  expect(events[0]).toMatchObject(event)
  expect(events[0].event_properties).toHaveProperty('currency', 'USD')
  expect(events[0]).not.toHaveProperty('currency')
  expect(events[1].revenue).toBe(0)
  expect(events[2]).not.toHaveProperty('revenue')
})
