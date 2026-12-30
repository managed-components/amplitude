import { describe, expect, it, vi } from 'vitest'
import { setup, start, minute } from './test-utils'

// https://github.com/managed-components/amplitude/issues/23
// https://managedcomponents.dev/specs/client/set/
// https://amplitude.com/docs/apis/analytics/http-v2#event-array-keys
describe('Session inactivity', () => {
  it('refreshes the session until storage expires it at the timeout', async () => {
    const sessionTimeout = 5 * minute
    const { emit, events, client, storage } = await setup({
      session_timeout: sessionTimeout,
    })
    const save = client.set
    let expiry: ReturnType<typeof setTimeout>
    client.set = (key, value, options) => {
      if (key === 'session_id' && typeof options?.expiry === 'number') {
        clearTimeout(expiry)
        expiry = setTimeout(() => storage.delete(key), options.expiry)
      }
      return save(key, value, options)
    }
    const set = vi.spyOn(client, 'set')
    await emit('pageview')
    vi.advanceTimersByTime(sessionTimeout - 1)
    await emit('event', { event_type: 'signup' })
    vi.advanceTimersByTime(sessionTimeout - 1)
    await emit('ecommerce', { products: [] }, 'Checkout Started')

    const writes = set.mock.calls.filter(([key]) => key === 'session_id')
    const session = ['session_id', String(start), { expiry: sessionTimeout }]
    expect(writes).toEqual([session, session, session])
    expect(events.map(event => event.session_id)).toEqual([start, start, start])

    vi.advanceTimersByTime(sessionTimeout - 1)
    expect(client.get('session_id')).toBe(String(start))
    vi.advanceTimersByTime(1)
    await emit('pageview')

    expect(events[3].device_id).toBe(events[0].device_id)
    expect(events[3].session_id).toBe(Date.now())
    expect(set).toHaveBeenCalledWith('session_id', String(Date.now()), {
      expiry: sessionTimeout,
    })
  })

  it('keeps session scope when session_timeout is unset', async () => {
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
