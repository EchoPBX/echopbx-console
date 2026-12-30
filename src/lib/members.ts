import { useQuery } from '@tanstack/react-query'
import { apiJSON } from '@/lib/api'
import type { UserItem } from '@/types'

export type InviteItem = { id: string; email: string; role: string; expiresAt: string }
export type RoleItem = { name: string; description: string }

// Every hook takes the tenant explicitly, so a platform admin can read any tenant
// without switching to it. Keys include the tenant for the same reason.

export function useTenantMembers(tenantId: string) {
  return useQuery({
    queryKey: ['tenantUsers', tenantId],
    queryFn: () => apiJSON<UserItem[]>('/v1/users', { tenantId, failure: 'Could not load the members of this tenant.' }),
  })
}

export function useTenantInvites(tenantId: string) {
  return useQuery({
    queryKey: ['tenantInvites', tenantId],
    queryFn: () => apiJSON<InviteItem[]>('/v1/invites', { tenantId, failure: 'Could not load the pending invites.' }),
  })
}

export function useAssignableRoles(tenantId: string) {
  return useQuery({
    queryKey: ['assignableRoles', tenantId],
    queryFn: () => apiJSON<RoleItem[]>('/v1/roles/assignable', { tenantId, failure: 'Could not load the roles.' }),
  })
}
