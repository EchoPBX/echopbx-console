import { afterEach, describe, expect, test } from 'bun:test'
import { storeCall, type CallAttempt } from '../src/lib/call-log'
import { inviteToken } from '../src/lib/invites'
import { changeTenant, forgetStoredTenant, getActiveTenant, subscribeActiveTenant } from '../src/lib/tenant-store'
import { tenantHeader } from '../src/services/gateway'

const originalFetch = globalThis.fetch
const originalStorage = globalThis.sessionStorage
afterEach(async () => {
  globalThis.fetch = originalFetch
  globalThis.sessionStorage = originalStorage
  await changeTenant(null)
})

const attempt: CallAttempt = { key: 'k', extensionId: 'e', tenantId: 'old', direction: 'outgoing', remoteNumber: '100', startedAt: '2026-12-30T10:00:00Z', established: false }

describe('a finished call', () => {
  test('is stored in the tenant it started in, and survives leaving the page', async () => {
    let init: RequestInit = {}
    globalThis.fetch = (async (_path: string, sent: RequestInit) => { init = sent; return new Response(null, { status: 201 }) }) as typeof fetch
    await changeTenant('new')
    expect(await storeCall(attempt)).toBe(true)
    expect(new Headers(init.headers).get(tenantHeader)).toBe('old')
    expect(init.keepalive).toBe(true)
    expect(JSON.parse(init.body as string).disposition).toBe('cancelled')
  })

  test('with an unusable number is not sent', async () => {
    globalThis.fetch = (async () => { throw new Error('sent') }) as unknown as typeof fetch
    expect(await storeCall({ ...attempt, remoteNumber: 'anonymous' })).toBe(false)
  })
})

describe('sign-out', () => {
  test('forgets the stored tenant without telling the console to render again', async () => {
    const stored = new Map<string, string>()
    globalThis.sessionStorage = {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => { stored.set(key, value) },
      removeItem: (key: string) => { stored.delete(key) },
    } as Storage
    await changeTenant('a')
    let told = 0
    const stop = subscribeActiveTenant(() => { told++ })
    forgetStoredTenant()
    stop()
    expect(stored.size).toBe(0)
    expect(told).toBe(0)
    expect(getActiveTenant()).toBe('a')
  })
})

describe('invite path', () => {
  test('reads the token', () => expect(inviteToken('/invite/ab%20c')).toBe('ab c'))
  test('a mangled escape does not throw', () => expect(inviteToken('/invite/%E0%A4%A')).toBe('%E0%A4%A'))
})
