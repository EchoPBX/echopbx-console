import { useState } from 'react'
import { Link } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { DataList } from '@/components/data-list'
import { PageHeader } from '@/components/page-header'
import { RowActions } from '@/components/row-actions'
import { TenantNameDialog, type TenantRecord } from '@/components/tenant-name-dialog'
import { apiCall, apiJSON } from '@/lib/api'
import { sessionKey } from '@/lib/session'

export type TenantSummary = TenantRecord & { members: number; extensions: number }

export function usePlatformTenants() {
  return useQuery({
    queryKey: ['platformTenants'],
    queryFn: () => apiJSON<TenantSummary[]>('/v1/platform/tenants', { failure: 'Could not load the tenants.' }),
  })
}

export function PlatformTenantsPage() {
  const queryClient = useQueryClient()
  const tenants = usePlatformTenants()
  const [creating, setCreating] = useState(false)
  const [renaming, setRenaming] = useState<TenantSummary | null>(null)
  const [deleting, setDeleting] = useState<TenantSummary | null>(null)
  const [deleteError, setDeleteError] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)

  const remove = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await apiCall(`/v1/platform/tenants/${deleting.id}`, { method: 'DELETE', failure: 'Could not delete the tenant.' })
      setDeleting(null)
      await queryClient.invalidateQueries({ queryKey: ['platformTenants'] })
      await queryClient.invalidateQueries({ queryKey: sessionKey })
    } catch (failure) {
      setDeleteError(failure instanceof Error ? failure.message : 'Could not delete the tenant.')
    } finally {
      setDeleteBusy(false)
    }
  }

  const deleteBlocked = (tenant: TenantSummary) => tenant.number === 1 ? 'Tenant 1 is the default tenant and cannot be deleted.' : tenant.extensions > 0 ? 'Remove its extensions and trunks first.' : ''

  const tenantLink = (tenant: TenantSummary) => <span className="inline-flex flex-wrap items-center gap-2 font-medium"><Link className="hover:underline pointer-coarse:py-3" to={`/platform/tenants/${tenant.id}`}>{tenant.name}</Link>{tenant.number === 1 && <Badge variant="secondary">Default</Badge>}</span>

  return <section className="py-6">
    <PageHeader title="Tenants" description="Each tenant has its own members, roles, extensions, outside lines and call flows." action={<Button onClick={() => setCreating(true)}>New tenant</Button>} />

    {tenants.isPending && <div role="status" aria-label="Loading tenants" className="mt-7 space-y-3"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>}
    {tenants.error && <div role="alert" className="mt-7 flex items-center justify-between gap-4 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">
      <span>{tenants.error.message}</span><Button variant="outline" size="sm" onClick={() => void tenants.refetch()}>Try again</Button>
    </div>}

    {tenants.data && <Card className="mt-6 shadow-none"><CardContent>
      {tenants.data.length === 0 ? <p className="py-6 text-sm text-muted-foreground">No tenants yet.</p> : <DataList
        label="Tenants"
        rows={tenants.data}
        rowKey={tenant => tenant.id}
        columns={[
          { header: 'No.', cell: tenant => <span className="font-mono text-xs">{tenant.number}</span>, className: 'w-20' },
          { header: 'Name', cell: tenantLink },
          { header: 'Members', cell: tenant => tenant.members, className: 'text-right tabular-nums' },
          { header: 'Extensions', cell: tenant => tenant.extensions, className: 'text-right tabular-nums' },
        ]}
        title={tenantLink}
        details={tenant => <><span className="font-mono">Tenant {tenant.number}</span><span>{tenant.members} member{tenant.members === 1 ? '' : 's'}</span><span>{tenant.extensions} extension{tenant.extensions === 1 ? '' : 's'}</span></>}
        actions={tenant => {
          const blocked = deleteBlocked(tenant)
          return <RowActions label={tenant.name} actions={[
            { label: 'Open', to: `/platform/tenants/${tenant.id}` },
            { label: 'Rename', onSelect: () => setRenaming(tenant) },
            { label: 'Delete tenant', destructive: true, disabled: blocked !== '', hint: blocked || undefined, onSelect: () => { setDeleteError(''); setDeleting(tenant) } },
          ]} />
        }}
      />}
    </CardContent></Card>}

    <TenantNameDialog open={creating} onOpenChange={setCreating} />
    <TenantNameDialog open={renaming !== null} onOpenChange={open => { if (!open) setRenaming(null) }} tenant={renaming ?? undefined} />

    <AlertDialog open={deleting !== null} onOpenChange={open => { if (!open && !deleteBusy) setDeleting(null) }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
          <AlertDialogDescription>This removes the tenant, its roles and its memberships. Accounts are kept, and they lose access to this tenant. This cannot be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        {deleteError && <p role="alert" className="text-sm text-fault">{deleteError}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleteBusy}>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={deleteBusy} onClick={event => { event.preventDefault(); void remove() }}>{deleteBusy ? 'Deleting…' : 'Delete tenant'}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>
}
