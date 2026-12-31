import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/lib/session'
import { gatewayFetch } from '@/services/gateway'

export type TenantChoice = { id: string; name: string; number: number; role: string }

/** Tenants the account can enter: its memberships, or every tenant for a platform admin. */
export function useTenantChoices() {
  const { memberships, platformAdmin } = useSession()
  const all = useQuery({
    queryKey: ['platformTenants'],
    enabled: platformAdmin,
    queryFn: async () => {
      const response = await gatewayFetch('/v1/platform/tenants')
      if (!response.ok) throw new Error('Could not load the tenants.')
      return response.json() as Promise<{ id: string; name: string; number: number }[]>
    },
  })
  const own = memberships.map(item => ({ id: item.tenantId, name: item.tenantName, number: item.tenantNumber, role: item.role }))
  const choices: TenantChoice[] = platformAdmin && all.data
    ? all.data.map(item => ({ id: item.id, name: item.name, number: item.number, role: own.find(member => member.id === item.id)?.role ?? 'platform admin' }))
    : own
  return { choices, error: all.error, loading: platformAdmin && all.isPending }
}
