import type {
  Client,
  Manager,
  MCEventListener,
} from '@managed-components/types'
import { runInNewContext } from 'node:vm'
import { afterEach, beforeEach, vi } from 'vitest'
import component from './index'

export const start = 1700000000000
export const minute = 60000

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(start)
})
afterEach(() => {
  vi.useRealTimers()
})

export async function setup(settings = {}) {
  const handlers: Record<string, MCEventListener> = {}
  const events: Record<string, unknown>[] = []
  const storage = new Map<string, string>()
  const window: { dataLayer: Record<string, unknown>[] } = { dataLayer: [] }

  function unused(): never {
    throw new Error('Unexpected API call')
  }

  const client: Client = {
    emitter: 'browser',
    url: new URL('https://example.test/'),
    userAgent: 'Mozilla/5.0',
    language: 'en',
    referer: '',
    ip: '192.0.2.1',
    get: key => storage.get(key),
    set(key, value) {
      if (value == null) storage.delete(key)
      else storage.set(key, value)
      return true
    },
    execute(code) {
      runInNewContext(code, { window })
      return true
    },
    fetch: unused,
    return: unused,
    attachEvent: unused,
    detachEvent: unused,
  }
  const manager: Manager = {
    name: 'test',
    addEventListener(type, handler) {
      handlers[type] = handler
      return true
    },
    async fetch(_url, init) {
      if (typeof init?.body !== 'string') throw new Error('Expected JSON')
      events.push(...JSON.parse(init.body).events)
      return new Response()
    },
    createEventListener: unused,
    get: unused,
    set: unused,
    route: unused,
    proxy: unused,
    serve: unused,
    useCache: unused,
    invalidateCache: unused,
    registerEmbed: unused,
    registerWidget: unused,
  }
  await component(manager, settings)

  async function emit(type: string, payload = {}, name?: string) {
    await handlers[type]({ type, payload, client, name })
  }

  return { emit, events, client, storage, window }
}
