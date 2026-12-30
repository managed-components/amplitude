# Amplitude Managed Component

## Supported Event Types

`pageview`, `ecommerce`, `event`

## General Information

This component sends events to [Amplitude HTTP V2](https://amplitude.com/docs/apis/analytics/http-v2#event-array-keys). The [component](src/index.ts) stores device and session IDs on the client. The caller supplies the user ID ([#22](https://github.com/managed-components/amplitude/issues/22)).

---

## Tool Settings

#### API Key `string` _required_

`api_key` Used to pass your Amplitude's Project API key. See [Find your Amplitude Project API Credentials](https://www.docs.developers.amplitude.com/analytics/find-api-credentials/) for help locating your credentials.

#### EU Data Residency `boolean` _optional_

`eu_data` For EU data residency, the project must first be set up inside [Amplitude EU](https://analytics.eu.amplitude.com/signup). Toggle on this field to change the standard endpoint with the EU residency endpoint: `https://api.eu.amplitude.com/2/httpapi`.

#### Minimum ID Length `Integer`, _optional_

`min_id_length` Use an [integer](https://amplitude.com/docs/apis/analytics/http-v2#options) to override the minimum length of user and device IDs. The [component](src/index.ts) forwards this setting unchanged, so supply a number such as `3` instead of the string `"3"`.

## Fields Description

Fields are properties that can/must be sent with certain events.

### Required Fields

##### Event Type `string` _required_

`event_type` Use `payload.event_type` for a regular event, for example `webcm.track('event', { event_type: 'signup' })`. The [component](src/index.ts) sends `pageview` for a page view and uses the [ecommerce event name](https://developers.cloudflare.com/zaraz/web-api/ecommerce/#list-of-supported-events) for ecommerce.

---

### Optional Fields

Amplitude distinguishes between Event Properties, User Properties, and Group Properties. To use these features, follow the instructions below.

##### Event Properties `object` _optional_

`event_properties` The [component](src/index.ts) copies event fields here after removing routing fields. It maps the `user_` and `groups_` prefixes separately.

##### User Properties `object` _optional_

`user_properties` Prefix each [user property](https://amplitude.com/docs/apis/analytics/http-v2#event-array-keys) with `user_`. For example, `webcm.track('event', { event_type: 'signup', user_name: 'My Name' })` sends `user_properties.name` with the value `My Name`.

##### Groups `object` _optional_

`groups` Prefix each [group](https://amplitude.com/docs/apis/analytics/http-v2#event-array-keys) with `groups_`. For example, `webcm.track('event', { event_type: 'signup', groups_company: 'My Company Name' })` sends `groups.company` with the value `My Company Name`.

##### User ID `string` _optional_

`user_id` Identifies a known user in [Amplitude HTTP V2](https://amplitude.com/docs/apis/analytics/http-v2#event-array-keys). [WebCM](https://github.com/cloudflare/webcm/blob/8fb1eb25dd242a36cc8ae5d7a62488862edc79b1/src/server.ts#L128-L135) moves the fields in `payload.data` to `payload.ecommerce` and leaves other top-level fields in place. Reading only `payload.user_id` missed IDs supplied solely in that nested object ([#22](https://github.com/managed-components/amplitude/issues/22)). The component [prefers an explicit top-level ID](src/user-id.test.ts) and falls back to the nested ID. It uses that same value for both `user_id` and `user_properties.id`. If neither ID is supplied, it omits both fields.

---

## Ecommerce

Amplitude allows sending the following types of ecommerce properties: `price`, `quantity`, `productId`, `revenue` and `revenueType`. You can see their definitions [here](https://www.docs.developers.amplitude.com/analytics/apis/http-v2-api/#keys-for-the-event-argument). In this implementation we do not use the `price` property.

This MC therefore, supports two types of Ecommerce events:

1. Order Completed
2. Order Refunded

You should use exactly these and send them as the `name` property for ecommerce to work. Together with each one, you can send the following properties:

1. `revenue`, `total` or `value` (the MC will first look for `revenue` and if not found, `value` and so on)
2. `products` - an array of products and their details

So for example, in WebCM the following snippet:

```javascript
webcm.track('ecommerce', {
  name: 'Order Completed',
  order_id: '1234',
  total: 30.0,
  revenue: 25.0,
  shipping: 3,
  tax: 2,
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

Will result in sending these Event Properties:

- `$price`: `25.0`
- `$productId`: `1111product,2222product`
- `$quantity`: `4`
- `$revenue`: `25.0`
- `$revenueType`: `Purchase`

---
