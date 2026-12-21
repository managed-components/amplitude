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
      ...getTransactionFields(event, ecomPayload),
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

  const getTransactionFields = (
    event: MCEvent,
    ecommerce?: MCEvent['payload']
  ) => {
    const payload = ecommerce ?? event.payload
    const purchase = ecommerce && event.name === 'Order Completed'
    const refund = ecommerce && event.name === 'Order Refunded'

    // Refunds may share an order ID with the purchase and other partial refunds.
    // https://amplitude.com/docs/data/sources/instrument-checkout-funnel#order-completed
    const insertId = payload.insert_id || (purchase && payload.order_id)
    const id =
      (typeof insertId === 'string' && insertId) ||
      Number.isSafeInteger(insertId)
        ? { insert_id: String(insertId) }
        : {}
    if (ecommerce && !purchase && !refund) return id

    // HTTP V2 requires an amount with productId or revenueType. Sending price
    // and quantity together would override the explicit revenue.
    // https://amplitude.com/docs/apis/analytics/http-v2#event-array-keys
    const amount = ecommerce
      ? payload.revenue ?? payload.total ?? payload.value
      : payload.revenue
    if (!Number.isFinite(amount)) return id

    const revenueType = purchase
      ? 'Purchase'
      : refund
      ? 'Refund'
      : payload.revenueType
    const currency =
      typeof payload.currency === 'string' && payload.currency.toUpperCase()
    const products: { product_id?: string; quantity?: number }[] =
      ecommerce && Array.isArray(payload.products) ? payload.products : []
    const productId = products.length
      ? products
          .map(product => product?.product_id)
          .filter(Boolean)
          .join()
      : payload.productId
    const quantities = products.map(product => product?.quantity)
    const quantity =
      payload.quantity ??
      (quantities.length &&
      quantities.every((units): units is number => Number.isSafeInteger(units))
        ? quantities.reduce((sum, units) => sum + units, 0)
        : undefined)

    return {
      ...id,
      revenue: refund ? -Math.abs(amount) : amount,
      ...(typeof revenueType === 'string' && revenueType && { revenueType }),
      ...(currency && /^[A-Z]{3}$/.test(currency) && { currency }),
      ...(typeof productId === 'string' && productId && { productId }),
      ...(Number.isSafeInteger(quantity) && { quantity }),
    }
  }

  const ecomDataMap = ({ payload, name }: MCEvent) => {
    const { ecommerce, ...fields } = payload
    return { ...fields, ...ecommerce, event_type: name }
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
