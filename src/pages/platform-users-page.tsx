import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { InviteDialog, type RoleOption } from '@/components/invite-dialog'
import { usePlatformTenants } from '@/pages/platform-tenants-page'
import { apiCall, apiJSON } from '@/lib/api'
import { useSession } from '@/lib/session'

export type AccountItem = {
  id: string
  email: string
  name: string
  platformAdmin: boolean
  memberships: { tenantId: string; tenantName: string; tenantNumber: number; role: string }[]
}

// Roles that every tenant is seeded with; an invite into several tenants picks from these.
const seededRoles: RoleOption[] = ['owner', 'admin', 'supervisor', 'agent'].map(name => ({ name }))

export function PlatformUsersPage() {
  const { profile } = useSession()
  const queryClient = useQueryClient()
  const accounts = useQuery({
    queryKey: ['platformUsers'],
    queryFn: () => apiJSON<AccountItem[]>('/v1/platform/users', { failure: 'Could not load the accounts.' }),
  })
  const tenants = usePlatformTenants()
  const [inviting, setInviting] = useState(false)
  const [deleting, setDeleting] = useState<AccountItem | null>(null)
  const [busyID, setBusyID] = useState('')
  const [error, setError] = useState('')

  const setAdmin = async (account: AccountItem, platformAdmin: boolean) => {
    setBusyID(account.id)
    setError('')
    try {
      await apiCall(`/v1/platform/users/${account.id}`, { method: 'PUT', body: { platformAdmin }, failure: 'Could not change platform admin access.' })
      await queryClient.invalidateQueries({ queryKey: ['platformUsers'] })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not change platform admin access.')
    } finally {
      setBusyID('')
    }
  }

  const remove = async () => {
    if (!deleting) return
    setBusyID(deleting.id)
    setError('')
    try {
      await apiCall(`/v1/platform/users/${deleting.id}`, { method: 'DELETE', failure: 'Could not delete the account.' })
      setDeleting(null)
      await queryClient.invalidateQueries({ queryKey: ['platformUsers'] })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not delete the account.')
    } finally {
      setBusyID('')
    }
  }

  return <section className="py-8">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">All users</h1>
        <p className="mt-2 text-sm text-muted-foreground">Every account, the tenants it belongs to, and platform admin access.</p>
      </div>
      <Button onClick={() => setInviting(true)} disabled={!tenants.data}>Invite account</Button>
    </div>
    {error && <p role="alert" className="mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}

    <Card className="mt-7 shadow-none"><CardHeader><CardTitle className="text-base">Accounts</CardTitle><CardDescription>Platform admins see and manage every tenant.</CardDescription></CardHeader><CardContent>
      {accounts.isPending && <div role="status" aria-label="Loading accounts" className="space-y-3"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>}
      {accounts.error && <div role="alert" className="flex items-center justify-between gap-4 text-sm text-fault"><span>{accounts.error.message}</span><Button variant="outline" size="sm" onClick={() => void accounts.refetch()}>Try again</Button></div>}
      {accounts.data && accounts.data.length === 0 && <p className="py-6 text-sm text-muted-foreground">No accounts yet.</p>}
      {accounts.data && accounts.data.length > 0 && <Table>
        <TableHeader><TableRow><TableHead>Account</TableHead><TableHead>Tenants</TableHead><TableHead>Platform admin</TableHead><TableHead className="text-right"><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
        <TableBody>{accounts.data.map(account => {
          const self = account.id === profile.id
          return <TableRow key={account.id}>
            <TableCell><div className="font-medium">{account.name}</div><div className="text-xs text-muted-foreground">{account.email}</div></TableCell>
            <TableCell><div className="flex flex-wrap gap-1.5">
              {account.memberships.length === 0 && <span className="text-sm text-muted-foreground">No tenants</span>}
              {account.memberships.map(membership => <Badge key={membership.tenantId} variant="outline" className="font-normal">{membership.tenantName} · <span className="capitalize">{membership.role}</span></Badge>)}
            </div></TableCell>
            <TableCell>
              <div className="flex items-center gap-2">
                <Switch aria-label={`Platform admin for ${account.name}`} checked={account.platformAdmin} disabled={busyID === account.id} onCheckedChange={value => void setAdmin(account, value)} />
                <span className="text-xs text-muted-foreground">{account.platformAdmin ? 'Yes' : 'No'}</span>
              </div>
            </TableCell>
            <TableCell className="text-right">
              {!self && <Button size="sm" variant="ghost" className="text-fault" disabled={busyID === account.id} onClick={() => { setError(''); setDeleting(account) }}>Delete account</Button>}
            </TableCell>
          </TableRow>
        })}</TableBody>
      </Table>}
    </CardContent></Card>

    {tenants.error && <p role="alert" className="mt-5 text-sm text-fault">{tenants.error.message} Inviting is unavailable until it loads.</p>}
    {tenants.data && <InviteDialog mode="platform" tenants={tenants.data} roles={seededRoles} open={inviting} onOpenChange={setInviting} />}

    <AlertDialog open={deleting !== null} onOpenChange={open => { if (!open && busyID === '') setDeleting(null) }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete the account for {deleting?.name}?</AlertDialogTitle>
          <AlertDialogDescription>This deletes the sign-in and removes its access to every tenant. It cannot be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        {error && <p role="alert" className="text-sm text-fault">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busyID !== ''}>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={busyID !== ''} onClick={event => { event.preventDefault(); void remove() }}>{busyID ? 'Deleting…' : 'Delete account'}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>
}
