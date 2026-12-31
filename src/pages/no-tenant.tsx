import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { useSession } from '@/lib/session'

export function NoTenantPage({ onLogout }: { onLogout: () => void }) {
  const { profile } = useSession()
  return <main className="flex min-h-svh items-center justify-center bg-background p-6">
    <Empty>
      <EmptyHeader>
        <EmptyTitle>You are not in a tenant yet</EmptyTitle>
        <EmptyDescription>{profile.email || profile.name} has no tenant. Ask an administrator to invite you.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent><Button type="button" variant="outline" onClick={onLogout}>Sign out</Button></EmptyContent>
    </Empty>
  </main>
}
