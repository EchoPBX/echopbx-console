import { useNavigate } from 'react-router'
import { ChevronRightIcon, Settings2Icon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '@/components/ui/item'
import { Skeleton } from '@/components/ui/skeleton'
import { platformRootLabel } from '@/lib/navigation'
import { useSession } from '@/lib/session'
import { useTenantChoices } from '@/lib/tenants'

export function SelectTenantPage({ onLogout }: { onLogout: () => void }) {
  const { platformAdmin, profile, selectTenant } = useSession()
  const { choices, loading, error } = useTenantChoices()
  const navigate = useNavigate()
  const choose = (id: string) => { navigate('/'); void selectTenant(id) }

  return <main className="flex min-h-svh flex-col items-center justify-center bg-background p-6">
    <div className="w-full max-w-md">
      <h1 className="text-2xl font-semibold tracking-tight">Choose a tenant</h1>
      <p className="mt-2 text-sm text-muted-foreground">Signed in as {profile.email || profile.name}.</p>
      {error && <p role="alert" className="mt-4 text-sm text-fault">{error.message}</p>}
      <ItemGroup className="mt-6 gap-2">
        {loading && <Skeleton className="h-16 w-full" />}
        {!loading && choices.map(choice => <Item key={choice.id} variant="outline" asChild>
          <button type="button" className="cursor-pointer bg-card text-left hover:bg-muted" onClick={() => choose(choice.id)}>
            <ItemContent>
              <ItemTitle>{choice.name}</ItemTitle>
              <ItemDescription className="font-mono">Tenant {choice.number}</ItemDescription>
            </ItemContent>
            <ItemActions><Badge variant="secondary">{choice.role}</Badge><ChevronRightIcon className="size-4" /></ItemActions>
          </button>
        </Item>)}
        {platformAdmin && <Item variant="muted" asChild>
          <button type="button" className="cursor-pointer text-left" onClick={() => navigate('/platform/tenants')}>
            <Settings2Icon className="size-4" />
            <ItemContent>
              <ItemTitle>{platformRootLabel}</ItemTitle>
              <ItemDescription>Tenants, accounts and system state.</ItemDescription>
            </ItemContent>
            <ItemActions><ChevronRightIcon className="size-4" /></ItemActions>
          </button>
        </Item>}
      </ItemGroup>
      <Button type="button" variant="ghost" className="mt-6" onClick={onLogout}>Sign out</Button>
    </div>
  </main>
}
