import type { Client } from '@managed-components/types'

// https://github.com/managed-components/amplitude/issues/20
export function shareIdentity(
  client: Client,
  event: string,
  deviceId: string,
  sessionId: number
) {
  const message = JSON.stringify({
    event,
    amplitude_identity: { deviceId, sessionId },
  })

  try {
    client.execute(`;
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push(${message});
    `)
  } catch {
    console.warn('Amplitude could not share the browser identity')
  }
}
