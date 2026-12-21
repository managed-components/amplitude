# Amplitude Managed Component

## Supported Event Types

`pageview`, `ecommerce`, `event`

## General Information

This Managed Component (MC) uses [Amplitude’s HTTP API v2](https://www.docs.developers.amplitude.com/analytics/apis/http-v2-api-quickstart/). It employs the Fetch API to send server-side requests to Amplitude’s endpoint. The MC assigns a User ID (UUID), Session ID (timestamp at the beginning of a session), and Event ID (counter) to every visitor. It uses the KV storage to save these.

---

## Tool Settings

#### API Key `string` _required_

`api_key` Used to pass your Amplitude's Project API key. See [Find your Amplitude Project API Credentials](https://www.docs.developers.amplitude.com/analytics/find-api-credentials/) for help locating your credentials.

#### EU Data Residency `boolean` _optional_

`eu_data` For EU data residency, the project must first be set up inside [Amplitude EU](https://analytics.eu.amplitude.com/signup). Toggle on this field to change the standard endpoint with the EU residency endpoint: `https://api.eu.amplitude.com/2/httpapi`.

#### Minimun Id Length `Integer`, _optional_

`min_id_length` Use this field to override the Device IDs and User IDs minimum length. For more information, see Amplitude's docs for [Options](https://www.docs.developers.amplitude.com/analytics/apis/http-v2-api/#options).

## Fields Description

Fields are properties that can/must be sent with certain events.

### Required Fields

##### Event Type `string` _required_

`event_type` Amplitude's `event_type` property should be holding the event name. In this implementation, the event name will be set to 'pageview' for a pageview event type. In case of event or ecommerce event types, it will recieve `payload.event_type`. For example, in WebCM, `webcm.track('event', {event_type: 'signup'})` will result in sending `event_type: 'signup'`.

---

### Optional Fields

Amplitude distinguishes between Event Properties, User Properties, and Group Properties. To use these features, follow the instructions below.

##### Event Properties `object` _optional_

`event_properties` All Properties are by default sent as `event_properties`. This is true with the exception of properties that begin with `user_` or `groups_` prefixes.

##### Insert ID `string` _optional_

`insert_id` identifies an event for [deduplication](https://amplitude.com/docs/apis/analytics/http-v2#event-deduplication). If omitted, the component uses the string `order_id` only for [Order Completed](https://amplitude.com/docs/data/sources/instrument-checkout-funnel#order-completed) events with a numeric amount. Give each refund a distinct `insert_id`.

##### User Properties `object` _optional_

`user_properties` To send `user_properties`, name your fields/event parameters with the prefix `"user_"`. For example, in WebCM: `webcm.track('event', { name: 'signup', user_name: 'My Name' })`. Since in WebCM, all event properties are automatically directed to the tool without the need for mapping configuration, the following code should add `user_name` to `user_properties`. It will omit the prefix from the property name, so it will send `name` as the key and `My Name` as the value.

##### Groups `object` _optional_

`groups` To send the `groups` property, name your fields/event parameters with the prefix `“groups_”`. For example, in WebCM: `webcm.track('event', {name: 'signup', groups_company: 'My Company Name'})`. Since in WebCM all of the event properties are automatically directed to the tool (without the need for mapping configuration), the following code should end up adding `groups_company` to `groups`. It will omit the prefix from the property name, so it will send `company` as the key and `My Company` as the value.

##### User ID `string` _optional_

`user_id` The `user_id` field is automatically generated with a random string unless it is specifically provided as a parameter with an event. In such cases, the provided value will override the automatically generated one.

---

## Ecommerce

For ecommerce, only `Order Completed` and `Order Refunded` with a numeric amount report revenue. Funnel events such as `Checkout Started` and orders without an amount keep their amounts and products in `event_properties`. The component sends [HTTP V2 revenue fields](https://amplitude.com/docs/apis/analytics/http-v2#event-array-keys) together so a product ID or revenue type never appears on its own.

The component prefers `revenue`, including zero. [Zaraz](https://developers.cloudflare.com/zaraz/web-api/ecommerce/#list-of-supported-parameters) and [Segment Ecommerce V2](https://www.twilio.com/docs/segment/connections/spec/ecommerce/v2#order-completed) define it as revenue excluding shipping and tax. If omitted, the component falls back to `total` (which can include shipping and tax), then `value`. The original fields stay in `event_properties`. Supply the actual amount refunded for a partial refund. Refunds use negative revenue.

Use a three-letter ISO 4217 currency code. The component uppercases it, joins product IDs and sums whole quantities unless an explicit quantity is supplied. Product prices stay in `event_properties` so they cannot override the order amount.

For example, this WebCM call reports a purchase of 25 USD.

```javascript
webcm.track('ecommerce', {
  name: 'Order Completed',
  order_id: '1234',
  total: 30.0,
  revenue: 25.0,
  shipping: 3,
  tax: 2,
  discount: 5,
  coupon: 'winter-sale',
  currency: 'USD',
  products: [
    {
      product_id: '1111product',
      sku: '1234',
      name: 'Shorts',
      price: 10,
      quantity: 2,
      category: 'shorts',
    },
    {
      product_id: '2222product',
      sku: '5678',
      name: 'T-shirt',
      price: 5,
      quantity: 2,
      category: 'T-shirts',
    },
  ],
})
```

The resulting HTTP V2 event includes the following top-level fields.

```json
{
  "insert_id": "1234",
  "productId": "1111product,2222product",
  "quantity": 4,
  "revenue": 25,
  "revenueType": "Purchase",
  "currency": "USD"
}
```

---
