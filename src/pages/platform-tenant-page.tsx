import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { DataList } from '@/components/data-list'
import { PageHeader } from '@/components/page-header'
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

  return <section className="py-6">
    <PageHeader
      title={tenant.name}
      description={`Tenant ${tenant.number} · ${tenant.members} member${tenant.members === 1 ? '' : 's'} · ${tenant.extensions} extension${tenant.extensions === 1 ? '' : 's'}`}
      action={<><Button variant="outline" onClick={() => setRenaming(true)}>Rename</Button><Button onClick={() => setInviting(true)} disabled={roles.isPending || !roles.data}>Invite member</Button></>}
    />

    {roles.error && <p role="alert" className="mt-5 text-sm text-fault">{roles.error.message} Inviting is unavailable until it loads.</p>}

    <Card className="mt-6 shadow-none"><CardHeader><CardTitle>Members</CardTitle></CardHeader><CardContent>
      {members.isPending && <div role="status" aria-label="Loading members" className="space-y-3"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>}
      {members.error && <div role="alert" className="flex items-center justify-between gap-4 text-sm text-fault"><span>{members.error.message}</span><Button variant="outline" size="sm" onClick={() => void members.refetch()}>Try again</Button></div>}
      {members.data && members.data.length === 0 && <p className="py-6 text-sm text-muted-foreground">No members yet. Invite someone to get started.</p>}
      {members.data && members.data.length > 0 && <DataList
        label="Members"
        rows={members.data}
        rowKey={member => member.id}
        columns={[
          { header: 'Name', cell: member => <span className="font-medium">{member.name}</span> },
          { header: 'Email', cell: member => <span className="text-muted-foreground">{member.email}</span> },
          { header: 'Role', cell: member => <span className="capitalize text-muted-foreground">{member.role}</span> },
        ]}
        title={member => member.name}
        details={member => <><span className="break-all">{member.email}</span><span className="capitalize">{member.role}</span></>}
      />}
    </CardContent></Card>

    <Card className="mt-6 shadow-none"><CardHeader><CardTitle>Pending invites</CardTitle></CardHeader><CardContent>
      <PendingInvitesTable tenantId={tenantID} invites={invites.data} loading={invites.isPending} error={invites.error} onRetry={() => void invites.refetch()} />
    </CardContent></Card>

    {roles.data && <InviteDialog mode="tenant" tenantId={tenantID} roles={roles.data} open={inviting} onOpenChange={setInviting} />}
    <TenantNameDialog open={renaming} onOpenChange={setRenaming} tenant={tenant} />
  </section>
}
