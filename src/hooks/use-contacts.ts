import { useQuery } from '@tanstack/react-query'
import { gatewayFetch } from '@/services/gateway'
import type { ContactItem } from '@/types'

/** The signed-in account's address book, or another account's for an administrator. */
export function useContacts(accountID?: string, enabled = true) {
  return useQuery({
    queryKey: [accountID ? 'userContacts' : 'myContacts', accountID ?? 'self'],
    enabled,
    queryFn: async () => {
      const response = await gatewayFetch(accountID ? `/v1/users/${accountID}/contacts` : '/v1/me/contacts', { credentials: 'same-origin', cache: 'no-store' })
      if (!accountID && response.status === 403) return []
      if (!response.ok) throw new Error('Could not load the address book.')
      return response.json() as Promise<ContactItem[]>
    },
  })
}
