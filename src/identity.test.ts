import { expect, it, vi } from 'vitest'
import { minute, setup, start } from './test-utils'

// https://github.com/managed-components/amplitude/issues/20
// https://amplitude.com/docs/sdks/analytics/browser/browser-sdk-2/identity-and-sessions#how-the-sdk-chooses-identifiers-on-load
// https://developers.google.com/tag-platform/tag-manager/datalayer
// https://github.com/cloudflare/managed-component-to-cloudflare-worker/blob/ac4adcebf49ecc5fb59851ce268e8cb20af64a24/src/handler.ts#L110-L121
it.each([
  {},
  { data_layer_identity: false },
  { data_layer_identity: 'false' },
  { data_layer_identity: '0' },
])('keeps sharing off for %j', async settings => {
  const { emit, events, window } = await setup(settings)
  await emit('event', { event_type: 'signup' })
  await emit('pageview')
  expect(events).toHaveLength(2)
  expect(window.dataLayer).toHaveLength(0)
})

it('shares the IDs on every pageview even when they are unchanged', async () => {
  const { emit, events, window } = await setup({
    data_layer_identity: true,
    session_timeout: '300000',
  })
  await emit('pageview')
  expect(events).toHaveLength(1)
  expect(events[0].device_id).toBeTruthy()
  expect(events[0].session_id).toBe(start)
  const message = {
    event: 'amplitude_identity',
    amplitude_identity: {
      deviceId: events[0].device_id,
      sessionId: start,
      sessionTimeout: 5 * minute,
    },
  }
  expect(window.dataLayer).toEqual([message])
  await emit('pageview')
  expect(events).toHaveLength(2)
  expect(window.dataLayer).toEqual([message, message])
})

it('shares a returning device and its new session under the configured name', async () => {
  const { emit, storage, window } = await setup({
    data_layer_identity: 'true',
    data_layer_event_name: 'analytics_ready',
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

it('shares IDs once when a regular event starts a session', async () => {
  const { emit, events, window } = await setup({ data_layer_identity: true })
  await emit('event', { event_type: 'signup' })
  expect(window.dataLayer).toEqual([
    {
      event: 'amplitude_identity',
      amplitude_identity: { deviceId: events[0].device_id, sessionId: start },
    },
  ])
  await emit('event', { event_type: 'amplitude_identity' })
  await emit('ecommerce', { products: [] }, 'Checkout Started')
  expect(events.map(event => event.event_type)).toEqual([
    'signup',
    'amplitude_identity',
    'Checkout Started',
  ])
  expect(window.dataLayer).toHaveLength(1)
})

it('shares a pageview device override without storing it', async () => {
  const { emit, window, storage } = await setup({ data_layer_identity: true })
  await emit('pageview', { device_id: 'pageview-device' })

  expect(storage.has('device_id')).toBe(false)
  expect(window.dataLayer[0].amplitude_identity).toEqual({
    deviceId: 'pageview-device',
    sessionId: start,
  })
})

// https://managedcomponents.dev/specs/manifest/permissions/
it('preserves native delivery when script permission is denied', async () => {
  const { emit, events, client } = await setup({ data_layer_identity: true })
  client.execute = () => false
  await emit('pageview')
  expect(events).toHaveLength(1)
})

// https://github.com/managed-components/amplitude/issues/23
it('shares a renewed session at checkout without waiting for a pageview', async () => {
  const { emit, events, storage, window } = await setup({
    data_layer_identity: true,
    data_layer_event_name: 'analytics_ready',
    session_timeout: 30 * minute,
  })
  await emit('pageview')
  const deviceId = events[0].device_id
  const sessionId = start + 31 * minute
  vi.setSystemTime(sessionId)
  storage.delete('session_id')
  await emit('ecommerce', { products: [] }, 'Checkout Started')

  expect(window.dataLayer).toHaveLength(2)
  expect(window.dataLayer[1]).toEqual({
    event: 'analytics_ready',
    amplitude_identity: { deviceId, sessionId, sessionTimeout: 30 * minute },
  })
  await emit('ecommerce', { products: [] }, 'Order Completed')
  expect(window.dataLayer).toHaveLength(2)
  expect(events).toMatchObject([
    { event_type: 'pageview', device_id: deviceId, session_id: start },
    {
      event_type: 'Checkout Started',
      device_id: deviceId,
      session_id: sessionId,
    },
    {
      event_type: 'Order Completed',
      device_id: deviceId,
      session_id: sessionId,
    },
  ])
})
