import { useEffect, useSyncExternalStore } from 'react'
import { useQuery, type QueryClient } from '@tanstack/react-query'
import { changeTenant, getActiveTenant, subscribeActiveTenant } from '@/lib/tenant-store'
import { gatewayFetch } from '@/services/gateway'

export type Membership = { tenantId: string; tenantName: string; tenantNumber: number; role: string }
export type Tenant = { id: string; name: string; number: number }
export type Me = {
  sub: string
  email: string
  name: string
  platformAdmin: boolean
  memberships: Membership[]
  tenant: Tenant | null
  role: string
  permissions: string[]
}

export const sessionKey = ['session'] as const

/** Where someone goes after sign-in, or when a tenant page has no tenant. */
export function landingPath(me: Pick<Me, 'platformAdmin' | 'memberships'>): '/' | '/select-tenant' | '/no-tenant' {
  if (me.platformAdmin) return '/select-tenant'
  if (me.memberships.length === 0) return '/no-tenant'
  return me.memberships.length === 1 ? '/' : '/select-tenant'
}

export function hasPermission(me: Me | null | undefined, permission: string): boolean {
  if (!me?.tenant) return false
  return ['owner', 'admin'].includes(me.role.trim().toLowerCase()) || me.permissions.includes(permission)
}

/** Softphone signalling cannot send headers, so the tenant travels in the URL. */
export function tenantSocketURL(url: string, tenantId: string): string {
  const next = new URL(url)
  next.searchParams.set('tenant', tenantId)
  return next.toString()
}

/** Drop everything cached for a tenant. The session itself is kept. */
export function dropTenantData(client: QueryClient) {
  client.removeQueries({ predicate: query => query.queryKey[0] !== sessionKey[0] })
}

/**
 * The signed-in account, or null when signed out. Leaves the stored tenant equal
 * to the returned one: it adopts an inferred tenant and forgets a refused one.
 */
export async function fetchMe(): Promise<Me | null> {
  const requested = getActiveTenant()
  const response = await gatewayFetch('/v1/auth/me')
  // The tenant was switched while we were asking: this answer is about the old one.
  if (getActiveTenant() !== requested) return fetchMe()
  if (response.status === 401) {
    await changeTenant(null)
    return null
  }
  if (!response.ok) throw new Error(`Could not load your account (${response.status}).`)
  const body = await response.json() as Partial<Me>
  const me: Me = {
    sub: body.sub ?? '',
    email: body.email?.trim() ?? '',
    name: body.name?.trim() || 'Signed-in user',
    platformAdmin: body.platformAdmin === true,
    memberships: body.memberships ?? [],
    tenant: body.tenant ?? null,
    role: body.role ?? '',
    permissions: body.permissions ?? [],
  }
  if (requested && me.tenant?.id !== requested) {
    // The membership or the tenant is gone: ask again without it.
    await changeTenant(null)
    return fetchMe()
  }
  if (!requested && me.tenant) await changeTenant(me.tenant.id)
  return me
}

export const sessionQuery = { queryKey: sessionKey, queryFn: () => fetchMe() }

export const useActiveTenantId = () => useSyncExternalStore(subscribeActiveTenant, getActiveTenant, getActiveTenant)

export function useSession() {
  const activeTenant = useActiveTenantId()
  const query = useQuery(sessionQuery)
  const me = query.data ?? null
  // Account details for another tenant are never shown; they are asked for again.
  const stale = Boolean(me) && activeTenant !== (me?.tenant?.id ?? null)
  const { isFetching, refetch, isError } = query
  useEffect(() => {
    if (stale && !isFetching && !isError) void refetch()
  }, [stale, isFetching, isError, refetch])
  const current = stale ? null : me
  return {
    isPending: query.isPending || (stale && !isError),
    error: query.data === undefined || stale ? query.error : null,
    retry: () => { void refetch() },
    me: current,
    profile: { id: current?.sub ?? '', name: current?.name ?? '', email: current?.email ?? '' },
    memberships: current?.memberships ?? [],
    platformAdmin: current?.platformAdmin ?? false,
    tenant: current?.tenant ?? null,
    role: current?.role ?? '',
    permissions: current?.permissions ?? [],
    can: (permission: string) => hasPermission(current, permission),
    selectTenant: (id: string | null) => changeTenant(id),
  }
}
