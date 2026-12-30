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

// Get the session ID stored in the client, if it does not exist, make a new one, save it in the client, and return it.

const getSessionId = (event: MCEvent) => {
  const { client } = event
  let sessionId = client.get('session_id')
  if (!sessionId) {
    sessionId = new Date().getTime().toString()
    client.set('session_id', sessionId, { scope: 'session' })
  }
  return sessionId
}

// Get the Event ID stored in the client, add +1 to it, and set the new value in the client
const getEventId = (event: MCEvent) => {
  const { client } = event
  let eventId = parseInt(client.get('event_id') as string) || 1
  eventId++
  client.set('event_id', eventId.toString(), { scope: 'infinite' })
}

// https://github.com/managed-components/amplitude/issues/21
// https://amplitude.com/docs/data/sources/instrument-checkout-funnel#checkout-event-spec
const getEcommerceRevenueType = (name: MCEvent['name']) => {
  if (name === 'Order Completed') return 'Purchase'
  if (name === 'Order Refunded') return 'Refund'
  return undefined
}

// https://github.com/managed-components/amplitude/issues/31
// https://amplitude.com/docs/apis/analytics/http-v2#event-array-keys
const getQuantity = (value: unknown) => {
  const quantity =
    typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof quantity === 'number' && Number.isSafeInteger(quantity)
    ? quantity
    : undefined
}

export default async function (manager: Manager, settings: ComponentSettings) {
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

    const revenueType = ecomPayload
      ? getEcommerceRevenueType(event.name)
      : undefined
    if (revenueType !== undefined) {
      payload.revenueType = revenueType
      payload.revenue ??= payload.total ?? payload.value
      if (revenueType === 'Refund' && typeof payload.revenue === 'number') {
        // Amplitude deducts refunds only when the amount is negative.
        // https://github.com/managed-components/amplitude/issues/30
        // https://amplitude.com/docs/apis/analytics/http-v2#event-array-keys
        payload.revenue = -Math.abs(payload.revenue)
      }
    }
    const reportRevenue =
      !ecomPayload || (revenueType !== undefined && payload.revenue != null)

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
      session_id: getSessionId(event),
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
      ...(reportRevenue && { revenue: payload.revenue ?? undefined }),
      ...(reportRevenue && { revenueType: payload.revenueType || undefined }),
      ...(reportRevenue && { productId: payload.productId || undefined }),
      quantity: getQuantity(payload.quantity),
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

  const ecomDataMap = (event: MCEvent) => {
    const { type, name } = event
    let { payload } = event
    payload = { ...payload, ...payload.ecommerce }
    delete payload.ecommerce
    if (type === 'ecommerce') {
      payload.event_type = name
      // An order without line items still has a valid event to send.
      // https://github.com/managed-components/amplitude/issues/31
      // https://amplitude.com/docs/apis/analytics/http-v2#event-array-keys
      const { products } = payload
      if (Array.isArray(products) && products.length) {
        const ids = products.map(product => product?.product_id)
        if (
          ids.every(id =>
            typeof id === 'string' ? id.trim() : Number.isSafeInteger(id)
          )
        ) {
          payload.productId ??= ids.join()
        }

        // https://developers.cloudflare.com/zaraz/web-api/ecommerce/#product-list-viewed
        const quantities = products.map(product =>
          getQuantity(product?.quantity)
        )
        if (quantities.every((value): value is number => value !== undefined)) {
          payload.quantity ??= quantities.reduce((sum, value) => sum + value, 0)
        }
      }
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
