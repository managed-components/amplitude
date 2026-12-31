import { expect, it } from 'vitest'
import { setup } from './test-utils'

// https://github.com/managed-components/amplitude/issues/22
// https://github.com/cloudflare/webcm/blob/8fb1eb25dd242a36cc8ae5d7a62488862edc79b1/src/server.ts#L128-L135
// https://amplitude.com/docs/apis/analytics/http-v2#event-array-keys
it('uses the ecommerce user ID when the top-level ID is missing', async () => {
  const { emit, events } = await setup()
  const ecommerce = { user_id: 'nested', products: [] }

  await emit('ecommerce', { ecommerce }, 'Checkout Started')
  await emit('ecommerce', { ecommerce, user_id: 'direct' }, 'Order Completed')
  await emit('ecommerce', { ecommerce: { products: [] } }, 'Checkout Started')

  expect(events[0]).toMatchObject({
    user_id: 'nested',
    user_properties: { id: 'nested' },
  })
  expect(events[1]).toMatchObject({
    user_id: 'direct',
    user_properties: { id: 'direct' },
  })
  expect(events[2]).not.toHaveProperty('user_id')
  expect(events[2].user_properties).not.toHaveProperty('id')
})
