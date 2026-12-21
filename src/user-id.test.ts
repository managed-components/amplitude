import { describe, expect, it } from 'vitest'
import { setup } from './test-utils'

describe('Ecommerce user identity', () => {
  it('uses the nested ID only when the top-level ID is absent', async () => {
    const { emit, events } = await setup()
    const ecommerce = { user_id: 'nested', products: [] }
    await emit('ecommerce', { ecommerce }, 'Checkout Started')
    await emit('ecommerce', { ecommerce, user_id: 'direct' }, 'Order Completed')
    await emit('ecommerce', { products: [] }, 'Order Completed')
    expect(events[0]).toMatchObject({
      user_id: 'nested',
      user_properties: { id: 'nested' },
    })
    expect(events[1]).toMatchObject({
      user_id: 'direct',
      user_properties: { id: 'direct' },
    })
    expect(events[2]).not.toHaveProperty('user_id')
  })
})

it('normalizes numeric IDs on ecommerce and ordinary events', async () => {
  const { emit, events } = await setup()
  await emit(
    'ecommerce',
    { ecommerce: { user_id: 123456, products: [] } },
    'Checkout Started'
  )
  await emit('event', { event_type: 'signup', user_id: 123456 })
  for (const event of events) {
    expect(event).toMatchObject({
      user_id: '123456',
      user_properties: { id: '123456' },
    })
  }
})

it('omits unusable IDs without dropping other user properties', async () => {
  const { emit, events } = await setup()
  for (const user_id of [
    'abc',
    'unknown',
    'undefined',
    true,
    {},
    'x'.repeat(1025),
  ]) {
    const ecommerce = { user_id, products: [], user_plan: 'basic' }
    await emit('ecommerce', { ecommerce }, 'Checkout Started')
    const event = events[events.length - 1]
    expect(event).not.toHaveProperty('user_id')
    expect(event.user_properties).toEqual({ plan: 'basic' })
  }
})

it('applies the configured minimum to both ID sources', async () => {
  const { emit, events } = await setup({ min_id_length: '3' })
  const ecommerce = { user_id: 'abc', products: [] }
  await emit('ecommerce', { ecommerce, user_id: 'xx' }, 'Checkout Started')
  await emit('ecommerce', { ecommerce, user_id: 123 }, 'Checkout Started')
  expect(events.map(event => event.user_id)).toEqual(['abc', '123'])
})
