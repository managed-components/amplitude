import { describe, expect, it, vi } from 'vitest'
import { setup, start, minute } from './test-utils'

describe('Browser identity handoff', () => {
  it('is opt-in and accepts text settings', async () => {
    for (const settings of [
      {},
      { exposeIdentity: 'false', trackPageviews: 'true' },
    ]) {
      const { emit, events, window } = await setup(settings)
      await emit('pageview')
      expect(events).toHaveLength(1)
      expect(window.dataLayer).toHaveLength(0)
    }
  })

  it('shares the first pageview IDs once per document, including on a returning visit', async () => {
    const { emit, events, storage, window } = await setup({
      exposeIdentity: true,
    })
    await emit('pageview')
    const deviceId = events[0].device_id
    expect(deviceId).toBeTruthy()
    expect(storage.get('device_id')).toBe(deviceId)
    expect(window.dataLayer).toEqual([
      {
        event: 'amplitude_identity_ready',
        amplitude_identity: {
          deviceId,
          sessionId: events[0].session_id,
        },
      },
    ])
    window.dataLayer.push({ event: 'unrelated' })
    await emit('pageview')
    expect(window.dataLayer).toHaveLength(2)
    window.dataLayer = []
    storage.delete('session_id')
    vi.setSystemTime(start + minute)
    await emit('pageview')
    expect(window.dataLayer).toEqual([
      {
        event: 'amplitude_identity_ready',
        amplitude_identity: { deviceId, sessionId: start + minute },
      },
    ])
  })

  it('can initialize before the first track without sending or counting a pageview', async () => {
    const { emit, events, storage, window } = await setup({
      exposeIdentity: 'true',
      trackPageviews: 'false',
    })
    await emit('pageview')
    expect(events).toEqual([])
    expect(storage.has('event_id')).toBe(false)
    expect(window.dataLayer).toHaveLength(1)
    await emit('event', { event_type: 'signup' })
    expect(events).toHaveLength(1)
    expect(window.dataLayer[0].amplitude_identity).toEqual({
      deviceId: events[0].device_id,
      sessionId: events[0].session_id,
    })
    expect(window.dataLayer).toHaveLength(1)
  })

  it('skips all pageview work when both options are off', async () => {
    const { emit, events, storage } = await setup({ trackPageviews: false })
    await emit('pageview')
    expect(storage.size).toBe(0)
    expect(events).toEqual([])
  })

  it('sends the native event even when browser execution fails', async () => {
    const { emit, events, client } = await setup({ exposeIdentity: true })
    client.execute = () => false
    await emit('pageview')
    client.execute = () => {
      throw new Error('Permission denied')
    }
    await emit('pageview')
    expect(events).toHaveLength(2)
  })

  it('uses the default event name for a blank setting', async () => {
    const { emit, window } = await setup({
      exposeIdentity: true,
      identityEventName: '  ',
    })
    await emit('pageview')
    expect(window.dataLayer[0].event).toBe('amplitude_identity_ready')
  })

  it('uses the configured name for pushes and ignores its own forwarded message', async () => {
    const { emit, events, window } = await setup({
      exposeIdentity: true,
      identityEventName: 'analytics_ready',
    })
    await emit('pageview', { device_id: 'custom-device' })
    await emit('pageview')
    await emit('event', { event_type: 'analytics_ready' })
    await emit('event', { event_type: 'signup' })
    expect(window.dataLayer).toEqual([
      {
        event: 'analytics_ready',
        amplitude_identity: { deviceId: 'custom-device', sessionId: start },
      },
    ])
    expect(events.map(e => e.event_type)).toEqual([
      'pageview',
      'pageview',
      'signup',
    ])
    expect(events[2].device_id).toBe('custom-device')
  })

  it('serializes the event name and device ID as data in the script', async () => {
    const identityEventName = 'quotes " and </script>'
    const { emit, client, window } = await setup({
      exposeIdentity: true,
      identityEventName,
    })
    const execute = client.execute
    const deviceId = '"</script><script>unexpected()</script>'
    const scripts: string[] = []
    client.execute = code => {
      scripts.push(code)
      return execute(code)
    }
    await emit('pageview', { device_id: deviceId })
    expect(scripts[0]).not.toContain('</script>')
    expect(window.dataLayer[0].event).toBe(identityEventName)
    expect(window.dataLayer[0].amplitude_identity).toEqual({
      deviceId,
      sessionId: start,
    })
  })
})

it('announces a session change on the first new event, without another pageview', async () => {
  const { emit, events, window, storage } = await setup({
    exposeIdentity: true,
    identityEventName: 'session_ready',
  })
  await emit('pageview')
  storage.delete('session_id')
  vi.setSystemTime(start + minute)
  await emit('event', { event_type: 'resume' })
  await emit('pageview')
  expect(window.dataLayer).toHaveLength(2)
  expect(window.dataLayer[1]).toEqual({
    event: 'session_ready',
    amplitude_identity: {
      deviceId: events[0].device_id,
      sessionId: start + minute,
      sessionChanged: true,
    },
  })
  expect(events[1].session_id).toBe(start + minute)
})

it('sends a numeric HTTP session ID even with sharing disabled', async () => {
  const { emit, events } = await setup()
  await emit('pageview')
  expect(events[0].session_id).toBe(start)
})

it.each(['event', 'ecommerce'])(
  'persists and shares the first %s device override',
  async type => {
    const { emit, events, storage, window } = await setup({
      exposeIdentity: true,
    })
    await emit(
      type,
      { device_id: 123456, event_type: 'visit', products: [] },
      'Checkout Started'
    )
    await emit('pageview')
    expect(storage.get('device_id')).toBe('123456')
    expect(events.map(e => e.device_id)).toEqual(['123456', '123456'])
    expect(window.dataLayer).toEqual([
      {
        event: 'amplitude_identity_ready',
        amplitude_identity: { deviceId: '123456', sessionId: start },
      },
    ])
  }
)

it('shares a changed device even within the same session', async () => {
  const { emit, events, window } = await setup({ exposeIdentity: true })
  await emit('pageview', { device_id: 'device-A' })
  await emit('event', { event_type: 'change', device_id: 'device-B' })
  await emit('event', { event_type: 'next' })
  expect(events.map(e => e.device_id)).toEqual([
    'device-A',
    'device-B',
    'device-B',
  ])
  expect(window.dataLayer.map(item => item.amplitude_identity)).toEqual([
    { deviceId: 'device-A', sessionId: start },
    { deviceId: 'device-B', sessionId: start },
  ])
})

it('replaces unusable stored IDs and ignores invalid overrides', async () => {
  const { emit, events, storage, window } = await setup({
    exposeIdentity: true,
  })
  storage.set('device_id', 'unknown')
  await emit('pageview', { device_id: 'abc' })
  const generated = events[0].device_id
  expect(generated).toMatch(/^[a-f0-9-]{36}$/)
  await emit('pageview', { device_id: '00000000-0000-0000-0000-000000000000' })
  expect(events[1].device_id).toBe(generated)
  expect(storage.get('device_id')).toBe(generated)
  expect(window.dataLayer).toHaveLength(1)
})

it('honors lower minimums and keeps unshared overrides event-specific', async () => {
  const { emit, events, storage } = await setup({ min_id_length: '3' })
  storage.set('device_id', 'original')
  await emit('pageview', { device_id: 123 })
  await emit('pageview')
  expect(events.map(e => e.device_id)).toEqual(['123', 'original'])
})

it('uses a fresh timestamp for a corrupt session cookie', async () => {
  const { emit, events, storage, window } = await setup({
    exposeIdentity: true,
  })
  storage.set('session_id', 'invalid')
  await emit('pageview')
  expect(events[0].session_id).toBe(start)
  expect(window.dataLayer[0].amplitude_identity).toMatchObject({
    sessionId: start,
  })
  expect(storage.get('session_id')).toBe(String(start))
})
