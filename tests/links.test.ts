import { describe, expect, test } from 'bun:test'
import { dialString, isOwnAdmin } from '../src/lib/links'
import { navSections, routeCrumbs } from '../src/lib/navigation'

describe('dialString', () => {
  test('wraps the peer tenant number and the extension in star codes', () => {
    expect(dialString(12, '101')).toBe('*12*101')
  })
})

describe('isOwnAdmin', () => {
  const memberships = [
    { tenantId: 't1', role: 'owner' },
    { tenantId: 't2', role: 'admin' },
    { tenantId: 't3', role: 'agent' },
  ]

  test('true for owner and admin of this tenant', () => {
    expect(isOwnAdmin(memberships, 't1')).toBe(true)
    expect(isOwnAdmin(memberships, 't2')).toBe(true)
  })

  test('false for agent of this tenant', () => {
    expect(isOwnAdmin(memberships, 't3')).toBe(false)
  })

  test('false for a tenant the user is not a member of', () => {
    expect(isOwnAdmin(memberships, 't9')).toBe(false)
  })

  test('false with no memberships', () => {
    expect(isOwnAdmin([], 't1')).toBe(false)
  })
})

describe('tenant links navigation', () => {
  const allowAll = () => true

  test('the item sits in the phone system section after outside lines', () => {
    const section = navSections('/', allowAll).find(item => item.label === 'Phone system')
    expect(section?.items.map(item => item.title)).toEqual(['Extensions', 'Outside lines', 'Tenant links', 'Call flows', 'Queues'])
    expect(section?.items.find(item => item.title === 'Tenant links')?.url).toBe('/tenant-links')
  })

  test('the item is hidden without extensions.manage', () => {
    const can = (permission: string) => permission !== 'extensions.manage'
    const items = navSections('/', can).flatMap(section => section.items.map(item => item.url))
    expect(items).not.toContain('/tenant-links')
  })

  test('the breadcrumb is Tenant links', () => {
    expect(routeCrumbs('/tenant-links', 'Acme').map(crumb => crumb.label)).toEqual(['Acme', 'Tenant links'])
  })
})
