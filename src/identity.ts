import type { Client } from '@managed-components/types'

// https://github.com/managed-components/amplitude/issues/20
export function shareIdentity(
  client: Client,
  event: string,
  deviceId: string,
  sessionId: number
) {
  // Both the configured event name and the device ID can contain a closing script tag.
  const message = JSON.stringify({
    event,
    amplitude_identity: { deviceId, sessionId },
  }).replace(/</g, '\\u003c')

  try {
    client.execute(`;
      (() => {
        const layer = window.dataLayer = window.dataLayer || []
        const message = ${message}
        const identity = message.amplitude_identity
        const previous = layer.findLast(item => item?.event === message.event && item.amplitude_identity)?.amplitude_identity
        if (previous?.deviceId === identity.deviceId && previous.sessionId === identity.sessionId) return
        layer.push(message)
      })();
    `)
  } catch {
    console.warn('Amplitude could not share the browser identity')
  }
}
