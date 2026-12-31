import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { apiJSON } from '@/lib/api'
import { inviteLink } from '@/lib/invites'

export type RoleOption = { name: string; description?: string }
export type TenantOption = { id: string; name: string; number: number }

type InvitedToken = { id: string; email: string; expiresAt: string; token: string }

type Props = { open: boolean; onOpenChange: (open: boolean) => void } & (
  | { mode: 'tenant'; tenantId: string; roles: RoleOption[] }
  | { mode: 'platform'; tenants: TenantOption[]; roles: RoleOption[] }
)

/**
 * Invites an email address into one tenant (one role) or into several tenants
 * (a role each). The link is shown once; the gateway keeps only its hash.
 */
export function InviteDialog(props: Props) {
  const { open, onOpenChange, roles } = props
  const queryClient = useQueryClient()
  const [email, setEmail] = useState('')
  // The least privileged role, so nobody is made an admin by leaving the default.
  const defaultRole = roles.find(item => item.name === 'agent')?.name ?? ''
  const [role, setRole] = useState(defaultRole)
  const [picked, setPicked] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<InvitedToken | null>(null)

  const reset = () => { setEmail(''); setRole(defaultRole); setPicked({}); setBusy(false); setError(''); setCreated(null) }
  const close = (next: boolean) => { if (!next) reset(); onOpenChange(next) }

  const selectedTenants = props.mode === 'platform'
    ? props.tenants.filter(tenant => picked[tenant.id] !== undefined)
    : []
  const canSubmit = !busy && email.trim() !== '' && (props.mode === 'tenant' ? role !== '' : selectedTenants.length > 0)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!canSubmit) return
    setBusy(true)
    setError('')
    try {
      const body = props.mode === 'tenant'
        ? { email: email.trim(), role }
        : { email: email.trim(), tenants: selectedTenants.map(tenant => ({ tenantId: tenant.id, role: picked[tenant.id] })) }
      const invite = props.mode === 'tenant'
        ? await apiJSON<InvitedToken>('/v1/invites', { method: 'POST', body, tenantId: props.tenantId, failure: 'Could not create the invite.' })
        : await apiJSON<InvitedToken>('/v1/platform/invites', { method: 'POST', body, failure: 'Could not create the invite.' })
      setCreated(invite)
      void queryClient.invalidateQueries({ queryKey: props.mode === 'tenant' ? ['tenantInvites', props.tenantId] : ['platformUsers'] })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not create the invite.')
    } finally {
      setBusy(false)
    }
  }

  return <Dialog open={open} onOpenChange={close}>
    <DialogContent className="max-w-lg">
      <DialogHeader>
        <DialogTitle>{created ? 'Invite link' : props.mode === 'tenant' ? 'Invite member' : 'Invite account'}</DialogTitle>
        <DialogDescription>{created
          ? 'Send this link to the person. It is shown only once and expires in 7 days.'
          : props.mode === 'tenant'
            ? 'They join this tenant with the role you choose once they accept.'
            : 'Choose each tenant and the role they get there. Nothing changes until they accept.'}</DialogDescription>
      </DialogHeader>
      {created ? <InviteLinkView invite={created} /> : <form onSubmit={event => void submit(event)} className="space-y-5">
        <FieldGroup className="gap-5">
          <Field>
            <FieldLabel htmlFor="invite-email">Email</FieldLabel>
            <Input id="invite-email" type="email" autoComplete="off" placeholder="person@example.com" required value={email} onChange={event => setEmail(event.target.value)} />
            <FieldDescription>An existing account is added only after it accepts the invite.</FieldDescription>
          </Field>
          {props.mode === 'tenant' ? <Field>
            <FieldLabel>Role</FieldLabel>
            <Select value={role} onValueChange={setRole}>
              <SelectTrigger aria-label="Role"><SelectValue placeholder="Choose a role" /></SelectTrigger>
              <SelectContent>{roles.map(item => <SelectItem key={item.name} value={item.name}>{item.name}{item.description ? ` — ${item.description}` : ''}</SelectItem>)}</SelectContent>
            </Select>
          </Field> : <fieldset className="space-y-3">
            <legend className="mb-2 text-sm font-medium">Tenants</legend>
            {props.tenants.length === 0 && <p className="text-sm text-muted-foreground">There are no tenants yet.</p>}
            {props.tenants.map(tenant => {
              const checked = picked[tenant.id] !== undefined
              return <div key={tenant.id} className="flex items-center gap-3">
                <Checkbox id={`invite-tenant-${tenant.id}`} checked={checked} onCheckedChange={value => setPicked(current => {
                  const next = { ...current }
                  if (value === true) next[tenant.id] = defaultRole || 'agent'
                  else delete next[tenant.id]
                  return next
                })} />
                <label htmlFor={`invite-tenant-${tenant.id}`} className="min-w-0 flex-1 truncate text-sm">{tenant.name} <span className="font-mono text-xs text-muted-foreground">#{tenant.number}</span></label>
                <Select value={picked[tenant.id] ?? ''} disabled={!checked} onValueChange={value => setPicked(current => ({ ...current, [tenant.id]: value }))}>
                  <SelectTrigger aria-label={`Role in ${tenant.name}`} className="w-40"><SelectValue placeholder="Role" /></SelectTrigger>
                  <SelectContent>{roles.map(item => <SelectItem key={item.name} value={item.name}>{item.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            })}
          </fieldset>}
        </FieldGroup>
        {error && <p role="alert" className="text-sm text-fault">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => close(false)}>Cancel</Button>
          <Button type="submit" disabled={!canSubmit}>{busy ? 'Creating…' : 'Create invite'}</Button>
        </div>
      </form>}
      {created && <div className="mt-5 flex justify-end"><Button onClick={() => close(false)}>Done</Button></div>}
    </DialogContent>
  </Dialog>
}

function InviteLinkView({ invite }: { invite: InvitedToken }) {
  const link = inviteLink(invite.token)
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // The field is selectable, so the person can copy it by hand.
      document.getElementById('invite-link')?.focus()
    }
  }
  return <div className="space-y-4">
    <p className="text-sm">Invite for <span className="font-medium">{invite.email}</span>, expires {new Date(invite.expiresAt).toLocaleDateString()}.</p>
    <div className="flex gap-2">
      <Input id="invite-link" readOnly value={link} className="font-mono text-xs" onFocus={event => event.currentTarget.select()} />
      <Button type="button" variant="outline" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy link'}</Button>
    </div>
    <p role="status" className="sr-only">{copied ? 'Invite link copied' : ''}</p>
  </div>
}

