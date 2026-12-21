import { expect, it } from 'vitest'
import { setup } from './test-utils'

it.each([
  [' 001 ', ' 001 '],
  [123456, '123456'],
  [0, '0'],
  ['', undefined],
  [null, undefined],
  [{ id: 'account' }, undefined],
])('maps %j to the native user ID', async (user_id, expected) => {
  const { emit, events } = await setup()
  await emit('event', { event_type: 'signup', user_id })
  await emit('ecommerce', { user_id, products: [] }, 'Checkout Started')
  expect(events.map(event => event.user_id)).toEqual([expected, expected])
  expect(events[0].user_properties).toEqual({ id: user_id })
})
