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
          sessionId: Number(events[0].session_id),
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
      sessionId: Number(events[0].session_id),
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
  expect(Number(events[1].session_id)).toBe(start + minute)
})
