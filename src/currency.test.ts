import { expect, it } from 'vitest'
import { setup } from './test-utils'

// https://github.com/managed-components/amplitude/issues/18
// https://developers.cloudflare.com/zaraz/web-api/ecommerce/#list-of-supported-parameters
// https://amplitude.com/docs/apis/analytics/http-v2#event-array-keys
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

// https://github.com/managed-components/amplitude/issues/18
// https://developers.cloudflare.com/zaraz/web-api/ecommerce/#product-viewed
// https://amplitude.com/docs/apis/analytics/http-v2#event-array-keys
it('uppercases only the native currency code', async () => {
  const { emit, events } = await setup()
  const ecommerce = { currency: 'usd', revenue: 5, products: [] }
  await emit('ecommerce', { ecommerce }, 'Order Completed')
  await emit('event', { event_type: 'renewal', currency: 'gbp', revenue: 5 })
  expect(events[0]).toMatchObject({
    currency: 'USD',
    event_properties: { currency: 'usd' },
  })
  expect(events[1]).toMatchObject({
    currency: 'GBP',
    event_properties: { currency: 'gbp' },
  })
})
