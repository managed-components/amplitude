import { describe, expect, it, vi } from 'vitest'
import { setup, start, minute } from './test-utils'

describe('Session inactivity', () => {
  it('refreshes activity across event types and rotates only after an idle gap', async () => {
    const { emit, events, storage } = await setup({ sessionTimeout: '1800000' })
    await emit('pageview')
    vi.setSystemTime(start + 20 * minute)
    await emit('event', { event_type: 'signup' })
    vi.setSystemTime(start + 40 * minute)
    await emit('ecommerce', { products: [] }, 'Checkout Started')
    vi.setSystemTime(start + 71 * minute)
    await emit('pageview')

    expect(events.map(event => event.session_id)).toEqual([
      start,
      start,
      start,
      start + 71 * minute,
    ])
    expect(storage.get('session_id')).toBe(String(start + 71 * minute))
    expect(new Set(events.map(event => event.device_id)).size).toBe(1)
  })

  it('keeps the session at the exact boundary and replaces a missing key', async () => {
    const { emit, events, storage } = await setup({
      sessionTimeout: 30 * minute,
    })
    await emit('pageview')
    vi.setSystemTime(start + 30 * minute)
    await emit('pageview')
    storage.delete('session_id')
    vi.setSystemTime(start + 31 * minute)
    await emit('pageview')
    expect(events.map(event => event.session_id)).toEqual([
      start,
      start,
      start + 31 * minute,
    ])
  })

  it('uses the existing start as the first activity if the timeout is newly enabled', async () => {
    const { emit, events, storage } = await setup({
      sessionTimeout: 30 * minute,
    })
    storage.set('session_id', String(start - 31 * minute))
    await emit('event', { event_type: 'return' })
    expect(events[0].session_id).toBe(start)
  })

  it.each([undefined, 0, -1, true, 'invalid'])(
    'keeps the stored ID with timeout %s',
    async sessionTimeout => {
      const { emit, storage, events } = await setup({ sessionTimeout })
      await emit('pageview')
      vi.setSystemTime(start + 14 * 60 * minute)
      await emit('event', { event_type: 'return' })
      expect(events[1].session_id).toBe(events[0].session_id)
      expect(events[0].session_id).toBe(start)
      expect(storage.has('last_activity')).toBe(false)
    }
  )
})

it('sends an integer event counter and numeric session ID across session changes', async () => {
  const { emit, events, storage } = await setup({ sessionTimeout: minute })
  await emit('pageview')
  await emit('event', { event_type: 'signup' })
  vi.setSystemTime(start + minute + 1)
  await emit('ecommerce', { products: [] }, 'Checkout Started')
  expect(events.map(e => e.event_id)).toEqual([1, 2, 3])
  expect(events.map(e => e.session_id)).toEqual([
    start,
    start,
    start + minute + 1,
  ])
  expect(storage.get('event_id')).toBe('3')
})

it('resumes a stored event counter and replaces an invalid session timestamp', async () => {
  const { emit, events, storage } = await setup()
  storage.set('event_id', '23')
  storage.set('session_id', 'invalid')
  await emit('pageview')
  expect(events[0]).toMatchObject({ event_id: 24, session_id: start })
  expect(storage.get('session_id')).toBe(String(start))
})
