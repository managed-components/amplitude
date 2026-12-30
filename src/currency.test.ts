import { expect, it } from 'vitest'
import { setup } from './test-utils'

it('sends currency at the top level and keeps the event property', async () => {
  const { emit, events } = await setup()
  const ecommerce = { currency: 'EUR', revenue: 25, products: [] }

  await emit('ecommerce', { ecommerce }, 'Order Completed')
  await emit('event', { event_type: 'renewal', currency: 'GBP', revenue: 10 })
  await emit('event', { event_type: 'signup' })

  expect(events[0]).toMatchObject({
    currency: 'EUR',
    event_properties: { currency: 'EUR' },
  })
  expect(events[1].currency).toBe('GBP')
  expect(events[2]).not.toHaveProperty('currency')
})
