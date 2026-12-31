import { useNavigate } from 'react-router'
import { ChevronRightIcon, Settings2Icon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item'
import { Skeleton } from '@/components/ui/skeleton'
import { platformRootLabel } from '@/lib/navigation'
import { useSession } from '@/lib/session'
import { useTenantChoices } from '@/lib/tenants'

export function SelectTenantPage({ onLogout }: { onLogout: () => void }) {
  const { platformAdmin, profile, selectTenant } = useSession()
  const { choices, loading, error } = useTenantChoices()
  const navigate = useNavigate()
  const choose = (id: string) => { navigate('/'); void selectTenant(id) }

  return <main className="flex min-h-svh flex-col items-center justify-center gap-8 bg-sidebar p-6 text-sidebar-foreground">
    <div className="flex items-center gap-3">
      <img src="/brand/echopbx-mark.svg" alt="" className="size-10 brightness-0 invert" />
      <span className="text-2xl font-semibold tracking-tight">EchoPBX</span>
    </div>
    <div className="w-full max-w-md rounded-2xl bg-card p-6 text-card-foreground shadow-xl shadow-black/30 sm:p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Choose a tenant</h1>
      <p className="mt-2 text-sm break-words text-muted-foreground">Signed in as {profile.email || profile.name}.</p>
      {error && <p role="alert" className="mt-4 text-sm text-fault">{error.message}</p>}
      <ItemGroup className="mt-6 gap-2">
        {loading && <Skeleton className="h-16 w-full" />}
        {!loading && choices.map(choice => <Item key={choice.id} variant="outline" asChild>
          <button type="button" className="cursor-pointer flex-nowrap text-left hover:border-primary hover:bg-primary/10" onClick={() => choose(choice.id)}>
            <ItemMedia aria-hidden className="size-10 rounded-md bg-sidebar font-mono text-sm text-sidebar-primary">{choice.number}</ItemMedia>
            <ItemContent className="min-w-0">
              <ItemTitle className="break-words">{choice.name}</ItemTitle>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><span className="font-mono">Tenant {choice.number}</span><Badge variant="secondary">{choice.role}</Badge></div>
            </ItemContent>
            <ItemActions><ChevronRightIcon className="size-4 text-muted-foreground" /></ItemActions>
          </button>
        </Item>)}
        {platformAdmin && <Item variant="muted" asChild>
          <button type="button" className="cursor-pointer text-left hover:bg-secondary" onClick={() => navigate('/platform/tenants')}>
            <ItemMedia aria-hidden className="size-10"><Settings2Icon className="size-5" /></ItemMedia>
            <ItemContent>
              <ItemTitle>{platformRootLabel}</ItemTitle>
              <ItemDescription>Tenants, accounts and system state.</ItemDescription>
            </ItemContent>
            <ItemActions><ChevronRightIcon className="size-4 text-muted-foreground" /></ItemActions>
          </button>
        </Item>}
      </ItemGroup>
    </div>
    <Button type="button" variant="ghost" className="text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-sidebar-ring" onClick={onLogout}>Sign out</Button>
  </main>
}
