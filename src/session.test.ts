import { describe, expect, it, vi } from 'vitest'
import { setup, start, minute } from './test-utils'

describe('Session inactivity', () => {
  it('refreshes the configured timeout and starts a new session after expiry', async () => {
    const sessionTimeout = 5 * minute
    const { emit, events, client, storage } = await setup({ sessionTimeout })
    const set = vi.spyOn(client, 'set')
    await emit('pageview')
    vi.setSystemTime(start + 3 * minute)
    await emit('event', { event_type: 'signup' })
    vi.setSystemTime(start + 6 * minute)
    await emit('ecommerce', { products: [] }, 'Checkout Started')

    const writes = set.mock.calls.filter(([key]) => key === 'session_id')
    const session = ['session_id', String(start), { expiry: sessionTimeout }]
    expect(writes).toEqual([session, session, session])
    expect(events.map(event => event.session_id)).toEqual([start, start, start])

    const renewed = Date.now() + sessionTimeout + 1
    vi.setSystemTime(renewed)
    storage.delete('session_id')
    await emit('pageview')

    expect(events[3].device_id).toBe(events[0].device_id)
    expect(events[3].session_id).toBe(renewed)
    expect(set).toHaveBeenCalledWith('session_id', String(renewed), {
      expiry: sessionTimeout,
    })
  })

  it('keeps session scope when sessionTimeout is unset', async () => {
    const { emit, client, events } = await setup()
    const set = vi.spyOn(client, 'set')
    await emit('pageview')
    vi.setSystemTime(start + 14 * 60 * minute)
    await emit('event', { event_type: 'return' })

    expect(events.map(event => event.session_id)).toEqual([start, start])
    const writes = set.mock.calls.filter(([key]) => key === 'session_id')
    const session = ['session_id', String(start), { scope: 'session' }]
    expect(writes).toEqual([session, session])
  })
})
