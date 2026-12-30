import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { DataList } from '@/components/data-list'
import { PageHeader } from '@/components/page-header'
import { RowActions } from '@/components/row-actions'
import { InviteDialog, type RoleOption } from '@/components/invite-dialog'
import { usePlatformTenants } from '@/pages/platform-tenants-page'
import { apiCall, apiJSON } from '@/lib/api'
import { sessionKey, useSession } from '@/lib/session'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { removalWarning } from '@/lib/revocation'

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
  // Giving up admin access can cut phones, so it asks first.
  const [demoting, setDemoting] = useState<AccountItem | null>(null)
  const [error, setError] = useState('')

  const setAdmin = async (account: AccountItem, platformAdmin: boolean) => {
    setBusyID(account.id)
    setError('')
    try {
      await apiCall(`/v1/platform/users/${account.id}`, { method: 'PUT', body: { platformAdmin }, failure: 'Could not change platform admin access.' })
      // Giving up your own access changes what this console may show.
      if (account.id === profile.id) await queryClient.invalidateQueries({ queryKey: sessionKey })
      await queryClient.invalidateQueries({ queryKey: ['platformUsers'] })
      setDemoting(null)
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

  const memberships = (account: AccountItem) => <span className="flex flex-wrap gap-1.5">
    {account.memberships.length === 0 && <span className="text-sm text-muted-foreground">No tenants</span>}
    {account.memberships.map(membership => <Badge key={membership.tenantId} variant="outline" className="font-normal">{membership.tenantName} · <span className="capitalize">{membership.role}</span></Badge>)}
  </span>
  const adminSwitch = (account: AccountItem) => <Switch aria-label={`Platform admin for ${account.name}`} checked={account.platformAdmin} disabled={busyID === account.id} onCheckedChange={value => { setError(''); if (value) void setAdmin(account, true); else setDemoting(account) }} />

  return <section className="py-6">
    <PageHeader title="All users" description="Platform admins see and manage every tenant." action={<Button onClick={() => setInviting(true)} disabled={!tenants.data}>Invite account</Button>} />
    {error && !demoting && <p role="alert" className="mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}

    <Card className="mt-6 shadow-none"><CardContent>
      {accounts.isPending && <div role="status" aria-label="Loading accounts" className="space-y-3"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>}
      {accounts.error && <div role="alert" className="flex items-center justify-between gap-4 text-sm text-fault"><span>{accounts.error.message}</span><Button variant="outline" size="sm" onClick={() => void accounts.refetch()}>Try again</Button></div>}
      {accounts.data && accounts.data.length === 0 && <p className="py-6 text-sm text-muted-foreground">No accounts yet.</p>}
      {accounts.data && accounts.data.length > 0 && <DataList
        label="Accounts"
        rows={accounts.data}
        rowKey={account => account.id}
        columns={[
          { header: 'Account', cell: account => <><div className="font-medium">{account.name}</div><div className="text-xs text-muted-foreground">{account.email}</div></> },
          { header: 'Tenants', cell: memberships, className: 'whitespace-normal' },
          { header: 'Platform admin', cell: adminSwitch },
        ]}
        title={account => account.name}
        details={account => <><span className="basis-full break-all">{account.email}</span>{memberships(account)}<span className="flex min-h-11 basis-full items-center gap-2">{adminSwitch(account)}Platform admin</span></>}
        actions={account => account.id === profile.id ? <span className="inline-block size-8" /> : <RowActions label={account.name} actions={[{ label: 'Delete account', destructive: true, disabled: busyID === account.id, onSelect: () => { setError(''); setDeleting(account) } }]} />}
      />}
    </CardContent></Card>

    {tenants.error && <p role="alert" className="mt-5 text-sm text-fault">{tenants.error.message} Inviting is unavailable until it loads.</p>}
    {tenants.data && <InviteDialog mode="platform" tenants={tenants.data} roles={seededRoles} open={inviting} onOpenChange={setInviting} />}

    <AlertDialog open={deleting !== null} onOpenChange={open => { if (!open && busyID === '') setDeleting(null) }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete the account for {deleting?.name}?</AlertDialogTitle>
          <AlertDialogDescription>This deletes the sign-in and removes its access to every tenant. {removalWarning} It cannot be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        {error && <p role="alert" className="text-sm text-fault">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busyID !== ''}>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={busyID !== ''} onClick={event => { event.preventDefault(); void remove() }}>{busyID ? 'Deleting…' : 'Delete account'}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <ConfirmDialog open={demoting !== null} onOpenChange={open => { if (!open) setDemoting(null) }} busy={busyID !== ''} error={error} title={`Remove platform admin access from ${demoting?.name ?? ''}?`} description="They keep their role in each tenant. Where that role cannot register extensions and place calls, the SIP passwords on their extensions change and the phones on them disconnect, including other users’ phones on shared extensions." confirmLabel="Remove admin access" onConfirm={() => { if (demoting) void setAdmin(demoting, false) }} />
  </section>
}
