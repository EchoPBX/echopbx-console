import { getActiveTenant } from '@/lib/tenant-store'

export const tenantHeader = 'X-EchoPBX-Tenant'

// Browser calls to the EchoPBX gateway. Credentials stay in the session cookie.
// An explicit tenant header wins, for work that started before a tenant switch.
export function gatewayFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  const tenant = getActiveTenant()
  if (tenant && !headers.has(tenantHeader)) headers.set(tenantHeader, tenant)
  return fetch(path, {
    cache: 'no-store',
    ...init,
    headers,
    credentials: 'same-origin',
  })
}
