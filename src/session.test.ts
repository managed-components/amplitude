import { describe, expect, it, vi } from 'vitest'
import { setup, start, minute } from './test-utils'

describe('Session inactivity', () => {
  it('refreshes the same session on pageviews, tracks and ecommerce events', async () => {
    const { emit, events, client } = await setup({ sessionTimeout: '1800000' })
    const set = vi.spyOn(client, 'set')
    await emit('pageview')
    vi.setSystemTime(start + 20 * minute)
    await emit('event', { event_type: 'signup' })
    vi.setSystemTime(start + 40 * minute)
    await emit('ecommerce', { products: [] }, 'Checkout Started')

    const writes = set.mock.calls.filter(([key]) => key === 'session_id')
    const session = ['session_id', String(start), { expiry: 30 * minute }]
    expect(writes).toEqual([session, session, session])
    expect(events.map(event => event.session_id)).toEqual([start, start, start])
  })

  it('starts a new session on the same device when storage expires the ID', async () => {
    const sessionTimeout = 5 * minute
    const { emit, events, client, storage } = await setup({ sessionTimeout })
    const set = vi.spyOn(client, 'set')
    await emit('pageview')
    const renewed = start + sessionTimeout + 1
    vi.setSystemTime(renewed)
    storage.delete('session_id')
    await emit('pageview')

    expect(events[1].device_id).toBe(events[0].device_id)
    expect(events[1].session_id).toBe(renewed)
    expect(set).toHaveBeenCalledWith('session_id', String(renewed), {
      expiry: sessionTimeout,
    })
  })

  it.each([undefined, 0, -1, true, 'invalid'])(
    'keeps session scope with timeout %s',
    async sessionTimeout => {
      const { emit, client, events } = await setup({ sessionTimeout })
      const set = vi.spyOn(client, 'set')
      await emit('pageview')
      vi.setSystemTime(start + 14 * 60 * minute)
      await emit('event', { event_type: 'return' })

      expect(events.map(event => event.session_id)).toEqual([start, start])
      const writes = set.mock.calls.filter(([key]) => key === 'session_id')
      const session = ['session_id', String(start), { scope: 'session' }]
      expect(writes).toEqual([session, session])
    }
  )
})
