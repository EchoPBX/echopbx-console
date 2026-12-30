import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { InviteDialog } from '@/components/invite-dialog'
import { PendingInvitesTable } from '@/components/pending-invites-table'
import { TenantNameDialog } from '@/components/tenant-name-dialog'
import { usePlatformTenants } from '@/pages/platform-tenants-page'
import { useAssignableRoles, useTenantInvites, useTenantMembers } from '@/lib/members'

export function PlatformTenantPage() {
  const { tenantID = '' } = useParams()
  const tenants = usePlatformTenants()
  const tenant = tenants.data?.find(item => item.id === tenantID)
  const members = useTenantMembers(tenantID)
  const invites = useTenantInvites(tenantID)
  const roles = useAssignableRoles(tenantID)
  const [inviting, setInviting] = useState(false)
  const [renaming, setRenaming] = useState(false)

  if (tenants.isPending) return <section className="py-8"><div role="status" aria-label="Loading tenant" className="space-y-4"><Skeleton className="h-8 w-56" /><Skeleton className="h-48 w-full" /></div></section>
  if (tenants.error) return <section className="py-8"><div role="alert" className="flex items-center justify-between gap-4 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">
    <span>{tenants.error.message}</span><Button variant="outline" size="sm" onClick={() => void tenants.refetch()}>Try again</Button>
  </div></section>
  if (!tenant) return <section className="py-8"><Empty className="border">
    <EmptyHeader><EmptyTitle>Tenant not found</EmptyTitle><EmptyDescription>It may have been deleted.</EmptyDescription></EmptyHeader>
    <EmptyContent><Button asChild variant="outline"><Link to="/platform/tenants">Back to tenants</Link></Button></EmptyContent>
  </Empty></section>

  return <section className="py-8">
    <Link to="/platform/tenants" className="text-sm text-muted-foreground hover:underline">Tenants</Link>
    <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight">{tenant.name}<Badge variant="secondary" className="font-mono">Tenant {tenant.number}</Badge></h1>
        <p className="mt-2 text-sm text-muted-foreground">{tenant.members} member{tenant.members === 1 ? '' : 's'} · {tenant.extensions} extension{tenant.extensions === 1 ? '' : 's'}</p>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" onClick={() => setRenaming(true)}>Rename</Button>
        <Button onClick={() => setInviting(true)} disabled={roles.isPending || !roles.data}>Invite member</Button>
      </div>
    </div>

    {roles.error && <p role="alert" className="mt-5 text-sm text-fault">{roles.error.message} Inviting is unavailable until it loads.</p>}

    <Card className="mt-7 shadow-none"><CardHeader><CardTitle className="text-base">Members</CardTitle><CardDescription>Accounts with access to this tenant, and their role here.</CardDescription></CardHeader><CardContent>
      {members.isPending && <div role="status" aria-label="Loading members" className="space-y-3"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>}
      {members.error && <div role="alert" className="flex items-center justify-between gap-4 text-sm text-fault"><span>{members.error.message}</span><Button variant="outline" size="sm" onClick={() => void members.refetch()}>Try again</Button></div>}
      {members.data && members.data.length === 0 && <p className="py-6 text-sm text-muted-foreground">No members yet. Invite someone to get started.</p>}
      {members.data && members.data.length > 0 && <Table>
        <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Role</TableHead></TableRow></TableHeader>
        <TableBody>{members.data.map(member => <TableRow key={member.id}>
          <TableCell className="font-medium">{member.name}</TableCell>
          <TableCell className="text-muted-foreground">{member.email}</TableCell>
          <TableCell className="capitalize text-muted-foreground">{member.role}</TableCell>
        </TableRow>)}</TableBody>
      </Table>}
    </CardContent></Card>

    <Card className="mt-7 shadow-none"><CardHeader><CardTitle className="text-base">Pending invites</CardTitle><CardDescription>Invites that have not been accepted yet. They expire after 7 days.</CardDescription></CardHeader><CardContent>
      <PendingInvitesTable tenantId={tenantID} invites={invites.data} loading={invites.isPending} error={invites.error} onRetry={() => void invites.refetch()} />
    </CardContent></Card>

    {roles.data && <InviteDialog mode="tenant" tenantId={tenantID} roles={roles.data} open={inviting} onOpenChange={setInviting} />}
    <TenantNameDialog open={renaming} onOpenChange={setRenaming} tenant={tenant} />
  </section>
}
