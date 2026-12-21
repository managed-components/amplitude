import { ComponentSettings, Manager, MCEvent } from '@managed-components/types'
import UAParser from 'ua-parser-js'

// Get the user ID stored in the client, if it does not exist, then do not set it.
const getUserId = (event: MCEvent): string | null => {
  const userId = event.payload.user_id
  if (!userId) {
    return null
  }
  return userId
}

// Get the device ID stored in the client, if it does not exist, make a random one, save it in the client, and return it.
const getDeviceId = (event: MCEvent) => {
  const { client } = event
  let deviceId = event.payload.device_id || client.get('device_id')
  if (!deviceId) {
    deviceId = crypto.randomUUID()
    client.set('device_id', deviceId, { scope: 'infinite' })
  }
  return deviceId
}

// Get the stored session ID or start a new session if it is missing or expired.
// https://github.com/managed-components/amplitude/issues/23
const getSessionId = (event: MCEvent, sessionTimeout: number) => {
  const { client } = event
  const sessionId = Number(client.get('session_id'))
  const now = Date.now()
  let active = Number.isSafeInteger(sessionId) && sessionId > 0

  // https://amplitude.com/docs/sdks/analytics/browser/browser-sdk-2/identity-and-sessions#how-sessions-work
  if (sessionTimeout) {
    const lastActivity = Number(client.get('last_activity') ?? sessionId)
    active = active && now - lastActivity <= sessionTimeout
    client.set('last_activity', String(now), { scope: 'session' })
  }

  if (active) return sessionId
  client.set('session_id', String(now), { scope: 'session' })
  return now
}

// Get the Event ID stored in the client, add +1 to it, and set the new value in the client
const getEventId = (event: MCEvent) => {
  const { client } = event
  let eventId = parseInt(client.get('event_id') as string) || 1
  eventId++
  client.set('event_id', eventId.toString(), { scope: 'infinite' })
}

export default async function (manager: Manager, settings: ComponentSettings) {
  const value = settings.sessionTimeout
  const timeout = typeof value === 'string' ? Number(value) : value
  const sessionTimeout =
    Number.isSafeInteger(timeout) && timeout > 0 ? timeout : 0

  const getEventData = (
    event: MCEvent,
    pageview: boolean,
    ecomPayload?: any
  ) => {
    const { client } = event
    const parsedUserAgent = UAParser(client.userAgent)
    const payload = ecomPayload ? ecomPayload : event.payload
    // eventData builds the eventData object to be used in the request body
    const userId = getUserId(event)
    delete payload.eu_data

    const eventData = {
      event_type: pageview ? 'pageview' : payload.event_type,
      ...(userId && {
        user_id: userId,
      }),
      event_properties: { url: client.url },
      user_properties: {},
      groups: {},
      language: client.language,
      ip: client.ip,
      event_id: getEventId(event),
      session_id: getSessionId(event, sessionTimeout),
      os_name: parsedUserAgent.os.name,
      os_version: parsedUserAgent.os.version,
      device_manufacturer: parsedUserAgent.device.vendor,
      device_model: parsedUserAgent.device.model,
      device_id: getDeviceId(event),
      ...(payload.app_version && {
        app_version: payload.app_version,
      }),
      ...(payload.insert_id && {
        insert_id: payload.insert_id,
      }),
      ...(payload.revenue && { revenue: payload.revenue }),
      ...(payload.revenueType && { revenueType: payload.revenueType }),
      ...(payload.productId && { productId: payload.productId }),
      ...(payload.quantity && { quantity: payload.quantity }),
    }

    for (const [key, value] of Object.entries(payload)) {
      if (key.startsWith('user_')) {
        eventData.user_properties[key.substring(5)] = value
      } else if (key.startsWith('groups_')) {
        eventData.groups[key.substring(7)] = value
      } else {
        eventData.event_properties[key] = value
      }
    }
    return eventData
  }

  // maps ecommerce data: ampliteude handles only transaction data (order completed/Refunded), the rest of the events will be just added to the event_properties object like any other event, but without the need for triggers)

  const ecomDataMap = (event: MCEvent) => {
    const { type, name } = event
    let { payload } = event
    payload = { ...payload, ...payload.ecommerce }
    delete payload.ecommerce
    if (type === 'ecommerce') {
      payload.event_type = name
      payload.productId = payload.products
        .map((product: any) => product.product_id)
        .join()
      payload.quantity ??= payload.products.reduce(
        (sum: any, product: any) => sum + parseInt(product.quantity, 10),
        0
      )
      payload.revenue = payload.revenue || payload.total || payload.value
      if (name === 'Order Completed') payload.revenueType = 'Purchase'
      else if (name === 'Order Refunded') payload.revenueType = 'Refund'
    }
    return payload
  }

  manager.addEventListener('pageview', async event => {
    const isEUEndpoint = !!event.payload.eu_data
    const eventData = getEventData(event, true)
    sendEvent(eventData, isEUEndpoint)
  })

  manager.addEventListener('event', async event => {
    const isEUEndpoint = !!event.payload.eu_data
    const eventData = getEventData(event, false)
    sendEvent(eventData, isEUEndpoint)
  })

  manager.addEventListener('ecommerce', async event => {
    const isEUEndpoint = !!event.payload.eu_data
    const ecomPayload = ecomDataMap(event)
    const eventData = getEventData(event, false, ecomPayload)
    sendEvent(eventData, isEUEndpoint)
  })

  // sendEvent function is the main functions to send a server side request
  const sendEvent = async (eventData: any, isEUEndpoint: boolean) => {
    const requestBody = {
      api_key: settings.api_key,
      ...(settings.min_id_length && {
        options: { min_id_length: settings.min_id_length },
      }), //if user configured a min_id_length in the options, include the options object
      events: [eventData],
    }

    const endpoint = isEUEndpoint
      ? 'https://api.eu.amplitude.com/2/httpapi'
      : 'https://api2.amplitude.com/2/httpapi'

    manager.fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
    })
  }
}
