// https://amplitude.com/docs/apis/analytics/http-v2#device-ids-and-user-ids-minimum-length
const invalidIds = new Set([
  'anonymous',
  'nil',
  'none',
  'null',
  'n/a',
  'na',
  'undefined',
  'unknown',
  '""',
  '00000000-0000-0000-0000-000000000000',
  '{}',
  'lmy47d',
  '0',
  '-1',
])

export function minIdLength(value: unknown) {
  const length = typeof value === 'string' ? Number(value) : value
  return typeof length === 'number' &&
    Number.isInteger(length) &&
    length > 0 &&
    length <= 1024
    ? length
    : 5
}

export function normalizeId(value: unknown, minimum: number) {
  if (typeof value !== 'string' && !Number.isSafeInteger(value)) return
  const id = String(value).trim()
  if (
    id.length < minimum ||
    id.length > 1024 ||
    invalidIds.has(id.toLowerCase())
  )
    return
  return id
}
