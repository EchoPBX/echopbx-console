import { useState } from 'react'
import { Link } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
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

  return <section className="py-8">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Tenants</h1>
        <p className="mt-2 text-sm text-muted-foreground">Every tenant is separate: its members, roles, extensions, trunks and dialplan.</p>
      </div>
      <Button onClick={() => setCreating(true)}>New tenant</Button>
    </div>

    {tenants.isPending && <div role="status" aria-label="Loading tenants" className="mt-7 space-y-3"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>}
    {tenants.error && <div role="alert" className="mt-7 flex items-center justify-between gap-4 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">
      <span>{tenants.error.message}</span><Button variant="outline" size="sm" onClick={() => void tenants.refetch()}>Try again</Button>
    </div>}

    {tenants.data && <Card className="mt-7 shadow-none"><CardHeader><CardTitle className="text-base">All tenants</CardTitle><CardDescription>{tenants.data.length} tenant{tenants.data.length === 1 ? '' : 's'}.</CardDescription></CardHeader><CardContent>
      <Table>
        <TableHeader><TableRow><TableHead className="w-20">No.</TableHead><TableHead>Name</TableHead><TableHead className="text-right">Members</TableHead><TableHead className="text-right">Extensions</TableHead><TableHead className="text-right"><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
        <TableBody>
          {tenants.data.map(tenant => {
            const blocked = deleteBlocked(tenant)
            return <TableRow key={tenant.id}>
              <TableCell className="font-mono text-xs">{tenant.number}</TableCell>
              <TableCell className="font-medium"><Link className="hover:underline" to={`/platform/tenants/${tenant.id}`}>{tenant.name}</Link>{tenant.number === 1 && <Badge variant="secondary" className="ml-2">Default</Badge>}</TableCell>
              <TableCell className="text-right tabular-nums">{tenant.members}</TableCell>
              <TableCell className="text-right tabular-nums">{tenant.extensions}</TableCell>
              <TableCell className="text-right"><div className="inline-flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => setRenaming(tenant)}>Rename</Button>
                <Button size="sm" variant="ghost" className="text-fault" disabled={blocked !== ''} title={blocked || 'Delete tenant'} onClick={() => { setDeleteError(''); setDeleting(tenant) }}>Delete</Button>
              </div></TableCell>
            </TableRow>
          })}
        </TableBody>
      </Table>
      {tenants.data.length === 0 && <p className="py-6 text-sm text-muted-foreground">No tenants yet.</p>}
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
