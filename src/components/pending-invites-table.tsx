import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { DataList } from '@/components/data-list'
import { RowActions } from '@/components/row-actions'
import { apiCall } from '@/lib/api'
import type { InviteItem } from '@/lib/members'

/** Pending invites of one tenant, each revocable with a confirmation. */
export function PendingInvitesTable({ tenantId, invites, loading, error, onRetry }: {
  tenantId: string
  invites: InviteItem[] | undefined
  loading: boolean
  error: Error | null
  onRetry: () => void
}) {
  const queryClient = useQueryClient()
  const [revoking, setRevoking] = useState<InviteItem | null>(null)
  const [busy, setBusy] = useState(false)
  const [revokeError, setRevokeError] = useState('')

  const revoke = async () => {
    if (!revoking) return
    setBusy(true)
    setRevokeError('')
    try {
      await apiCall(`/v1/invites/${revoking.id}`, { method: 'DELETE', tenantId, failure: 'Could not revoke the invite.' })
      setRevoking(null)
      await queryClient.invalidateQueries({ queryKey: ['tenantInvites', tenantId] })
    } catch (failure) {
      setRevokeError(failure instanceof Error ? failure.message : 'Could not revoke the invite.')
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <div role="status" aria-label="Loading invites" className="space-y-3 py-2"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>
  if (error) return <div role="alert" className="flex items-center justify-between gap-4 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">
    <span>{error.message}</span><Button variant="outline" size="sm" onClick={onRetry}>Try again</Button>
  </div>

  return <>
    {invites && invites.length === 0 && <p className="py-6 text-sm text-muted-foreground">No pending invites.</p>}
    {invites && invites.length > 0 && <DataList
      label="Pending invites"
      rows={invites}
      rowKey={invite => invite.id}
      columns={[
        { header: 'Email', cell: invite => <span className="font-medium">{invite.email}</span> },
        { header: 'Role', cell: invite => <span className="capitalize text-muted-foreground">{invite.role}</span> },
        { header: 'Expires', cell: invite => <span className="text-muted-foreground">{new Date(invite.expiresAt).toLocaleDateString()}</span> },
      ]}
      title={invite => invite.email}
      details={invite => <><span className="capitalize">{invite.role}</span><span>Expires {new Date(invite.expiresAt).toLocaleDateString()}</span></>}
      actions={invite => <RowActions label={invite.email} actions={[{ label: 'Revoke invite', destructive: true, onSelect: () => { setRevokeError(''); setRevoking(invite) } }]} />}
    />}

    <AlertDialog open={revoking !== null} onOpenChange={open => { if (!open && !busy) setRevoking(null) }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Revoke invite for {revoking?.email}?</AlertDialogTitle>
          <AlertDialogDescription>The invite link stops working. You can send a new invite later.</AlertDialogDescription>
        </AlertDialogHeader>
        {revokeError && <p role="alert" className="text-sm text-fault">{revokeError}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Keep invite</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={busy} onClick={event => { event.preventDefault(); void revoke() }}>{busy ? 'Revoking…' : 'Revoke invite'}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>
}
