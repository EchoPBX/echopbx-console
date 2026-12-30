import { useState } from 'react'
import { Link } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { InviteDialog } from '@/components/invite-dialog'
import { PendingInvitesTable } from '@/components/pending-invites-table'
import { apiCall } from '@/lib/api'
import { useAssignableRoles, useTenantInvites, useTenantMembers } from '@/lib/members'
import { useSession } from '@/lib/session'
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

  return <section className="py-8">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Members</h1>
        <p className="mt-2 text-sm text-muted-foreground">People who can sign in to {tenant?.name ?? 'this tenant'}, and the invites still waiting for an answer.</p>
      </div>
      <Button onClick={() => setInviting(true)} disabled={!roles.data}>Invite member</Button>
    </div>
    {error && <p role="alert" className="mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}
    {roles.error && <p role="alert" className="mt-5 text-sm text-fault">{roles.error.message} Inviting is unavailable until it loads.</p>}

    <Tabs defaultValue="members" className="mt-7">
      <TabsList>
        <TabsTrigger value="members">Members{members.data ? ` (${members.data.length})` : ''}</TabsTrigger>
        <TabsTrigger value="invites">Pending invites{invites.data ? ` (${invites.data.length})` : ''}</TabsTrigger>
      </TabsList>

      <TabsContent value="members" className="mt-5">
        <Card className="shadow-none"><CardHeader><CardTitle className="text-base">Active members</CardTitle><CardDescription>Removing a member keeps their account, so they can still sign in to other tenants.</CardDescription></CardHeader><CardContent>
          {members.isPending && <div role="status" aria-label="Loading members" className="space-y-3"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>}
          {members.error && <div role="alert" className="flex items-center justify-between gap-4 text-sm text-fault"><span>{members.error.message}</span><Button variant="outline" size="sm" onClick={() => void members.refetch()}>Try again</Button></div>}
          {members.data && members.data.length === 0 && <p className="py-6 text-sm text-muted-foreground">No active members found.</p>}
          {members.data && members.data.length > 0 && <Table>
            <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Role</TableHead><TableHead className="text-right"><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
            <TableBody>{members.data.map(user => <TableRow key={user.id}>
              <TableCell className="font-medium">{user.name}</TableCell>
              <TableCell className="text-muted-foreground">{user.email}</TableCell>
              <TableCell className="capitalize text-muted-foreground">{user.role}</TableCell>
              <TableCell className="text-right"><div className="inline-flex items-center gap-2">
                <Link className="font-medium text-connected hover:underline" to={`/users/${user.id}`}>View details</Link>
                {user.id !== currentUserID && <Button size="sm" variant="ghost" className="text-fault" disabled={busy} onClick={() => { setError(''); setRemoving(user) }}>Remove from tenant</Button>}
              </div></TableCell>
            </TableRow>)}</TableBody>
          </Table>}
        </CardContent></Card>
      </TabsContent>

      <TabsContent value="invites" className="mt-5">
        <Card className="shadow-none"><CardHeader><CardTitle className="text-base">Pending invites</CardTitle><CardDescription>An invite joins its person once they accept. The link expires after 7 days.</CardDescription></CardHeader><CardContent>
          <PendingInvitesTable tenantId={tenantId} invites={invites.data} loading={invites.isPending} error={invites.error} onRetry={() => void invites.refetch()} />
        </CardContent></Card>
      </TabsContent>
    </Tabs>

    {roles.data && <InviteDialog mode="tenant" tenantId={tenantId} roles={roles.data} open={inviting} onOpenChange={setInviting} />}

    <AlertDialog open={removing !== null} onOpenChange={open => { if (!open && !busy) setRemoving(null) }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {removing?.name} from {tenant?.name ?? 'this tenant'}?</AlertDialogTitle>
          <AlertDialogDescription>Their account is kept, so they can still sign in to other tenants. Their extension assignments and address book in this tenant are removed.</AlertDialogDescription>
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
