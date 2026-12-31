import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DataList } from '@/components/data-list'
import { PageHeader } from '@/components/page-header'
import { RowActions } from '@/components/row-actions'
import { InviteDialog } from '@/components/invite-dialog'
import { PendingInvitesTable } from '@/components/pending-invites-table'
import { apiCall } from '@/lib/api'
import { useAssignableRoles, useTenantInvites, useTenantMembers } from '@/lib/members'
import { useSession } from '@/lib/session'
import { removalWarning } from '@/lib/revocation'
import type { UserItem } from '@/types'

export function UsersPage({ currentUserID }: { currentUserID: string }) {
  const { tenant } = useSession()
  const tenantId = tenant?.id ?? ''
  const queryClient = useQueryClient()
  const members = useTenantMembers(tenantId)
  const invites = useTenantInvites(tenantId)
  const roles = useAssignableRoles(tenantId)
  const [inviting, setInviting] = useState(false)
  const [removing, setRemoving] = useState<UserItem | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const remove = async () => {
    if (!removing) return
    setBusy(true)
    setError('')
    try {
      await apiCall(`/v1/users/${removing.id}`, { method: 'DELETE', tenantId, failure: 'Could not remove this member.' })
      setRemoving(null)
      await queryClient.invalidateQueries({ queryKey: ['tenantUsers', tenantId] })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not remove this member.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="py-6">
    <PageHeader title="Members" description={`People who can sign in to ${tenant?.name ?? 'this tenant'}.`} action={<Button onClick={() => setInviting(true)} disabled={!roles.data}>Invite member</Button>} />
    {error && <p role="alert" className="mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}
    {roles.error && <p role="alert" className="mt-5 text-sm text-fault">{roles.error.message} Inviting is unavailable until it loads.</p>}

    <Tabs defaultValue="members" className="mt-6">
      <TabsList className="mt-0">
        <TabsTrigger value="members">Members{members.data ? ` (${members.data.length})` : ''}</TabsTrigger>
        <TabsTrigger value="invites">Pending invites{invites.data ? ` (${invites.data.length})` : ''}</TabsTrigger>
      </TabsList>

      <TabsContent value="members" className="mt-5">
        <Card className="shadow-none"><CardContent>
          {members.isPending && <div role="status" aria-label="Loading members" className="space-y-3"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>}
          {members.error && <div role="alert" className="flex items-center justify-between gap-4 text-sm text-fault"><span>{members.error.message}</span><Button variant="outline" size="sm" onClick={() => void members.refetch()}>Try again</Button></div>}
          {members.data && members.data.length === 0 && <p className="py-6 text-sm text-muted-foreground">No active members found.</p>}
          {members.data && members.data.length > 0 && <DataList
            label="Members"
            rows={members.data}
            rowKey={user => user.id}
            columns={[
              { header: 'Name', cell: user => <span className="font-medium">{user.name}</span> },
              { header: 'Email', cell: user => <span className="text-muted-foreground">{user.email}</span> },
              { header: 'Role', cell: user => <span className="capitalize text-muted-foreground">{user.role}</span> },
            ]}
            title={user => user.name}
            details={user => <><span className="break-all">{user.email}</span><span className="capitalize">{user.role}</span></>}
            actions={user => <RowActions label={user.name} actions={[
              { label: 'View details', to: `/users/${user.id}` },
              ...(user.id !== currentUserID ? [{ label: 'Remove from tenant', destructive: true, disabled: busy, onSelect: () => { setError(''); setRemoving(user) } }] : []),
            ]} />}
          />}
        </CardContent></Card>
      </TabsContent>

      <TabsContent value="invites" className="mt-5">
        <Card className="shadow-none"><CardContent>
          <PendingInvitesTable tenantId={tenantId} invites={invites.data} loading={invites.isPending} error={invites.error} onRetry={() => void invites.refetch()} />
        </CardContent></Card>
      </TabsContent>
    </Tabs>

    {roles.data && <InviteDialog mode="tenant" tenantId={tenantId} roles={roles.data} open={inviting} onOpenChange={setInviting} />}

    <AlertDialog open={removing !== null} onOpenChange={open => { if (!open && !busy) setRemoving(null) }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {removing?.name} from {tenant?.name ?? 'this tenant'}?</AlertDialogTitle>
          <AlertDialogDescription>Their account is kept, so they can still sign in to other tenants. Their extension assignments and address book in this tenant are removed. {removalWarning}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && <p role="alert" className="text-sm text-fault">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={busy} onClick={event => { event.preventDefault(); void remove() }}>{busy ? 'Removing…' : 'Remove from tenant'}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>
}
