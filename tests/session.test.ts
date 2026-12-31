import { afterEach, describe, expect, test } from 'bun:test'
import { QueryClient } from '@tanstack/react-query'
import { documentTitle, isPathActive, navSections, routeCrumbs } from '../src/lib/navigation'
import { dropTenantData, fetchMe, hasPermission, landingPath, tenantSocketURL, type Me, type Membership } from '../src/lib/session'
import { changeTenant, getActiveTenant, onBeforeTenantChange } from '../src/lib/tenant-store'
import { gatewayFetch, tenantHeader } from '../src/services/gateway'

const membership = (id: string): Membership => ({ tenantId: id, tenantName: id, tenantNumber: 1, role: 'agent' })
const me = (over: Partial<Me> = {}): Me => ({ sub: 'u', email: 'a@example.test', name: 'A', platformAdmin: false, memberships: [], tenant: null, role: '', permissions: [], ...over })

const originalFetch = globalThis.fetch
const sent: (string | null)[] = []
function answer(respond: (tenant: string | null) => Response) {
  globalThis.fetch = (async (_path: string, init: RequestInit) => {
    const tenant = new Headers(init.headers).get(tenantHeader)
    sent.push(tenant)
    return respond(tenant)
  }) as typeof fetch
}

afterEach(async () => {
  globalThis.fetch = originalFetch
  sent.length = 0
  await changeTenant(null)
})

describe('landingPath', () => {
  test('one tenant goes to the dashboard', () => expect(landingPath(me({ memberships: [membership('a')] }))).toBe('/'))
  test('several tenants choose', () => expect(landingPath(me({ memberships: [membership('a'), membership('b')] }))).toBe('/select-tenant'))
  test('a platform admin chooses, even with one tenant or none', () => {
    expect(landingPath(me({ platformAdmin: true, memberships: [membership('a')] }))).toBe('/select-tenant')
    expect(landingPath(me({ platformAdmin: true }))).toBe('/select-tenant')
  })
  test('no tenant', () => expect(landingPath(me())).toBe('/no-tenant'))
})

describe('tenant header', () => {
  test('gatewayFetch sends the active tenant and keeps other headers', async () => {
    let headers = new Headers()
    globalThis.fetch = (async (_path: string, init: RequestInit) => { headers = new Headers(init.headers); return new Response() }) as typeof fetch
    await gatewayFetch('/v1/users')
    expect(headers.has(tenantHeader)).toBe(false)
    await changeTenant('t1')
    await gatewayFetch('/v1/users', { headers: { 'Content-Type': 'application/json' } })
    expect(headers.get(tenantHeader)).toBe('t1')
    expect(headers.get('Content-Type')).toBe('application/json')
    await gatewayFetch('/v1/me/calls', { headers: { [tenantHeader]: 'earlier' } })
    expect(headers.get(tenantHeader)).toBe('earlier')
  })

  test('the softphone socket carries the tenant', () => {
    expect(tenantSocketURL('wss://pbx.test/v1/softphone/ws', 't1')).toBe('wss://pbx.test/v1/softphone/ws?tenant=t1')
  })

  test('work before a switch runs while the old tenant is still active', async () => {
    await changeTenant('old')
    const seen: (string | null)[] = []
    const stop = onBeforeTenantChange(() => { seen.push(getActiveTenant()) })
    await changeTenant('new')
    stop()
    expect(seen).toEqual(['old'])
    expect(getActiveTenant()).toBe('new')
  })
})

describe('fetchMe', () => {
  const tenant = { id: 'a', name: 'Acme', number: 1 }

  test('signed out is null', async () => {
    answer(() => new Response('', { status: 401 }))
    expect(await fetchMe()).toBeNull()
  })

  test('adopts the tenant the gateway inferred', async () => {
    answer(() => Response.json(me({ tenant })))
    await fetchMe()
    expect(getActiveTenant()).toBe('a')
  })

  test('forgets a tenant the account can no longer enter', async () => {
    await changeTenant('gone')
    answer(() => Response.json(me()))
    const result = await fetchMe()
    expect(result?.tenant).toBeNull()
    expect(getActiveTenant()).toBeNull()
    expect(sent).toEqual(['gone', null])
  })
})

describe('tenant switch', () => {
  test('drops everything cached for the previous tenant and keeps the session', () => {
    const client = new QueryClient()
    client.setQueryData(['session'], me())
    client.setQueryData(['extensions'], [{ id: '1' }])
    dropTenantData(client)
    expect(client.getQueryData(['extensions'])).toBeUndefined()
    expect(client.getQueryData(['session'])).toBeDefined()
  })
})

describe('navigation', () => {
  test('permissions need a tenant; owners have all', () => {
    expect(hasPermission(me({ role: 'owner' }), 'users.manage')).toBe(false)
    expect(hasPermission(me({ role: 'owner', tenant: { id: 'a', name: 'A', number: 1 } }), 'users.manage')).toBe(true)
  })

  test('breadcrumb starts with the tenant or EchoPBX settings', () => {
    expect(documentTitle(routeCrumbs('/users/42', 'Acme'))).toBe('Acme · Members · Member')
    expect(documentTitle(routeCrumbs('/platform/system-state', 'Acme'))).toBe('EchoPBX settings · System state')
  })

  test('detail pages keep their parent active', () => {
    expect(isPathActive('/extensions/1', '/extensions')).toBe(true)
    expect(isPathActive('/history', '/')).toBe(false)
  })

  test('empty groups are hidden', () => {
    expect(navSections('/', () => false).map(section => section.label)).toEqual(['Workspace'])
  })
})
