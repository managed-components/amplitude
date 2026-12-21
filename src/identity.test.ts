import { expect, it } from 'vitest'
import { setup, start } from './test-utils'

it.each([{}, { dataLayerIdentity: 'false' }])(
  'keeps sharing off for %j',
  async settings => {
    const { emit, events, window } = await setup(settings)
    await emit('pageview')
    expect(events).toHaveLength(1)
    expect(window.dataLayer).toHaveLength(0)
  }
)

it('shares the IDs on every pageview even when they are unchanged', async () => {
  const { emit, events, window } = await setup({ dataLayerIdentity: 'true' })
  await emit('pageview')
  expect(events).toHaveLength(1)
  expect(events[0].device_id).toBeTruthy()
  expect(Number(events[0].session_id)).toBe(start)
  const message = {
    event: 'amplitude_identity_ready',
    amplitude_identity: { deviceId: events[0].device_id, sessionId: start },
  }
  expect(window.dataLayer).toEqual([message])
  await emit('pageview')
  expect(events).toHaveLength(2)
  expect(window.dataLayer).toEqual([message, message])
})

it('shares a returning device and its new session under the configured name', async () => {
  const { emit, storage, window } = await setup({
    dataLayerIdentity: true,
    dataLayerEventName: 'analytics_ready',
  })
  storage.set('device_id', 'returning-device')
  await emit('pageview')
  expect(window.dataLayer).toEqual([
    {
      event: 'analytics_ready',
      amplitude_identity: { deviceId: 'returning-device', sessionId: start },
    },
  ])
})

it('sends regular and ecommerce events without sharing IDs', async () => {
  const { emit, events, window } = await setup({ dataLayerIdentity: true })
  await emit('event', { event_type: 'amplitude_identity_ready' })
  await emit('ecommerce', { products: [] }, 'Checkout Started')
  expect(events.map(event => event.event_type)).toEqual([
    'amplitude_identity_ready',
    'Checkout Started',
  ])
  expect(window.dataLayer).toHaveLength(0)
})

it('shares a pageview device override without storing it', async () => {
  const { emit, window, storage } = await setup({ dataLayerIdentity: true })
  await emit('pageview', { device_id: 'pageview-device' })

  expect(storage.has('device_id')).toBe(false)
  expect(window.dataLayer[0].amplitude_identity).toEqual({
    deviceId: 'pageview-device',
    sessionId: start,
  })
})

it('preserves native delivery when execution fails', async () => {
  const { emit, events, client } = await setup({ dataLayerIdentity: true })
  client.execute = () => false
  await emit('pageview')
  client.execute = () => {
    throw new Error('Permission denied')
  }
  await emit('pageview')
  expect(events).toHaveLength(2)
})
