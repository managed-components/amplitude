import { expect, it, vi } from 'vitest'
import { minute, setup, start } from './test-utils'

it.each([
  [{}, 1],
  [{ exposeIdentity: 'false', trackPageviews: 'true' }, 1],
  [{ trackPageviews: false }, 0],
])('keeps sharing off for %j', async (settings, count) => {
  const { emit, events, storage, window } = await setup(settings)
  await emit('pageview')
  expect(events).toHaveLength(count)
  expect(window.dataLayer).toHaveLength(0)
  if (!count) expect(storage.size).toBe(0)
})

it.each([true, false])(
  'shares the first pair once with trackPageviews=%s',
  async trackPageviews => {
    const { emit, events, storage, window } = await setup({
      exposeIdentity: 'true',
      trackPageviews: String(trackPageviews),
    })
    await emit('pageview')
    expect(events).toHaveLength(trackPageviews ? 1 : 0)
    if (!trackPageviews) expect(storage.has('event_id')).toBe(false)
    window.dataLayer.push({ event: 'unrelated' })
    await emit('pageview')
    await emit('event', { event_type: 'signup' })
    const deviceId = storage.get('device_id')
    expect(deviceId).toBeTruthy()
    expect(window.dataLayer).toEqual([
      {
        event: 'amplitude_identity_ready',
        amplitude_identity: { deviceId, sessionId: start },
      },
      { event: 'unrelated' },
    ])
    for (const event of events) {
      expect(event).toMatchObject({ device_id: deviceId, session_id: start })
    }
  }
)

it('shares a new session without another pageview and ignores forwarded pushes', async () => {
  const { emit, events, storage, window } = await setup({
    exposeIdentity: true,
    identityEventName: 'analytics_ready',
  })
  await emit('pageview')
  await emit('event', { event_type: 'analytics_ready' })
  storage.delete('session_id')
  vi.setSystemTime(start + minute)
  await emit('event', { event_type: 'resume', device_id: 'event-only' })
  expect(events[1].device_id).toBe('event-only')
  expect(events.map(e => e.event_type)).toEqual(['pageview', 'resume'])
  expect(window.dataLayer).toHaveLength(2)
  expect(window.dataLayer[1]).toEqual({
    event: 'analytics_ready',
    amplitude_identity: {
      deviceId: events[0].device_id,
      sessionId: start + minute,
    },
  })
})

it.each([true, false])(
  'keeps device overrides event-specific with sharing=%s',
  async exposeIdentity => {
    const { emit, events, storage, window } = await setup({ exposeIdentity })
    storage.set('device_id', 'original')
    await emit('pageview')
    for (const device_id of ['other-device', 123456, '', { id: 'invalid' }]) {
      await emit('event', { event_type: 'visit', device_id })
    }
    await emit('pageview')
    expect(events.map(e => e.device_id)).toEqual([
      'original',
      'other-device',
      '123456',
      'original',
      'original',
      'original',
    ])
    expect(storage.get('device_id')).toBe('original')
    expect(window.dataLayer).toHaveLength(exposeIdentity ? 1 : 0)
  }
)

it('serializes the event name and pageview device ID as data', async () => {
  const event = 'quotes " and </script>'
  const deviceId = '"</script><script>unexpected()</script>'
  const { emit, client, window, storage } = await setup({
    exposeIdentity: true,
    identityEventName: event,
  })
  const execute = client.execute
  client.execute = code => {
    expect(code).not.toContain('</script>')
    return execute(code)
  }
  await emit('pageview', { device_id: deviceId })
  expect(storage.has('device_id')).toBe(false)
  expect(window.dataLayer).toEqual([
    { event, amplitude_identity: { deviceId, sessionId: start } },
  ])
})

it('preserves native delivery when execution fails', async () => {
  const { emit, events, client } = await setup({ exposeIdentity: true })
  client.execute = () => false
  await emit('pageview')
  client.execute = () => {
    throw new Error('Permission denied')
  }
  await emit('pageview')
  expect(events).toHaveLength(2)
})

it('replaces an invalid stored timestamp before sharing', async () => {
  const { emit, events, storage, window } = await setup({
    exposeIdentity: true,
  })
  storage.set('session_id', 'invalid')
  await emit('pageview')
  expect(events[0].session_id).toBe(start)
  expect(window.dataLayer[0].amplitude_identity).toMatchObject({
    sessionId: start,
  })
})
