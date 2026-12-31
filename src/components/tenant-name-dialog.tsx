import { useEffect, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { apiCall } from '@/lib/api'
import { sessionKey } from '@/lib/session'

export type TenantRecord = { id: string; name: string; number: number }

/** Creates a tenant (no `tenant`) or renames one. */
export function TenantNameDialog({ open, onOpenChange, tenant, onSaved }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  tenant?: TenantRecord
  onSaved?: (tenant: TenantRecord | null) => void
}) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) { setName(tenant?.name ?? ''); setError(''); setBusy(false) }
  }, [open, tenant])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    setBusy(true)
    setError('')
    try {
      const response = tenant
        ? await apiCall(`/v1/platform/tenants/${tenant.id}`, { method: 'PUT', body: { name: trimmed }, failure: 'Could not rename the tenant.' })
        : await apiCall('/v1/platform/tenants', { method: 'POST', body: { name: trimmed }, failure: 'Could not create the tenant.' })
      const saved = await response.json() as TenantRecord
      await queryClient.invalidateQueries({ queryKey: ['platformTenants'] })
      await queryClient.invalidateQueries({ queryKey: sessionKey })
      onSaved?.(saved)
      onOpenChange(false)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save the tenant.')
    } finally {
      setBusy(false)
    }
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle>{tenant ? 'Rename tenant' : 'New tenant'}</DialogTitle>
        <DialogDescription>{tenant ? `Tenant ${tenant.number}. Names are unique across tenants.` : 'A tenant has its own members, roles, extensions, outside lines and call flows.'}</DialogDescription>
      </DialogHeader>
      <form className="space-y-5" onSubmit={event => void submit(event)}>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="tenant-name">Name</FieldLabel>
            <Input id="tenant-name" required maxLength={80} value={name} onChange={event => setName(event.target.value)} autoFocus />
          </Field>
        </FieldGroup>
        {error && <p role="alert" className="text-sm text-fault">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" disabled={busy || !name.trim()}>{busy ? 'Saving…' : tenant ? 'Save name' : 'Create tenant'}</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>
}
