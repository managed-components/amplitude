import type { Client } from '@managed-components/types'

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
        for (let i = layer.length - 1; i >= 0; i--) {
          const item = layer[i]
          if (!item || item.event !== message.event || !item.amplitude_identity) continue
          const previous = item.amplitude_identity
          if (previous.deviceId === identity.deviceId) {
            if (previous.sessionId === identity.sessionId) return
            identity.sessionChanged = true
          }
          break
        }
        layer.push(message)
      })();
    `)
  } catch {
    console.warn('Amplitude could not share the browser identity')
  }
}
