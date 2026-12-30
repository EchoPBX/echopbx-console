import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CallHistory } from '@/components/calls/call-history'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { apiCall } from '@/lib/api'
import { removalWarning, roleChangeNeedsConfirmation } from '@/lib/revocation'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { DataList } from '@/components/data-list'
import { PageHeader } from '@/components/page-header'
import { RowActions } from '@/components/row-actions'
import { toast } from 'sonner'
import { gatewayFetch } from '@/services/gateway'
import type { ContactItem, ExtensionItem, UserItem } from '@/types'

export function UserDetailRoute({ viewerIsOwner, currentUserID }: { viewerIsOwner: boolean; currentUserID: string }) {
  const { userID = '' } = useParams()
  return <UserDetailPage userID={userID} viewerIsOwner={viewerIsOwner} currentUserID={currentUserID} />
}

export function AccountAddressBook({ userID }: { userID: string }) {
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState<ContactItem | null>(null)
  const [name, setName] = useState('')
  const [number, setNumber] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [pendingRemove, setPendingRemove] = useState<ContactItem | null>(null)
  const [removing, setRemoving] = useState(false)
  const contactsQuery = useQuery({
    queryKey: ['userContacts', userID],
    queryFn: async () => {
      const response = await gatewayFetch(`/v1/users/${userID}/contacts`, { credentials: 'same-origin', cache: 'no-store' })
      if (!response.ok) throw new Error('Could not load this address book.')
      return response.json() as Promise<ContactItem[]>
    },
  })
  const contacts = contactsQuery.data ?? []
  const reset = () => { setEditing(null); setName(''); setNumber(''); setError('') }
  const save = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const response = await gatewayFetch(editing ? `/v1/users/${userID}/contacts/${editing.id}` : `/v1/users/${userID}/contacts`, {
        method: editing ? 'PUT' : 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), number: number.trim() }),
      })
      if (!response.ok) throw new Error((await response.text()).trim() || 'Could not save contact.')
      reset()
      await queryClient.invalidateQueries({ queryKey: ['userContacts', userID] })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save contact.')
    } finally {
      setSaving(false)
    }
  }
  const remove = async (contact: ContactItem) => {
    setRemoving(true)
    setError('')
    try {
      const response = await gatewayFetch(`/v1/users/${userID}/contacts/${contact.id}`, { method: 'DELETE', credentials: 'same-origin' })
      if (!response.ok) throw new Error((await response.text()).trim() || 'Could not remove contact.')
      setPendingRemove(null)
      if (editing?.id === contact.id) reset()
      toast.success(`${contact.name} removed from this address book.`)
      await queryClient.invalidateQueries({ queryKey: ['userContacts', userID] })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not remove contact.')
    } finally {
      setRemoving(false)
    }
  }
  return <Card className="mt-7 shadow-none"><CardHeader><CardTitle className="text-base">Address book</CardTitle><CardDescription>Add, edit, or remove the names and numbers saved on this account.</CardDescription></CardHeader><CardContent className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
    <div>
      {contactsQuery.isPending && <p className="text-sm text-muted-foreground">Loading contacts…</p>}
      {contactsQuery.error && <p role="alert" className="text-sm text-fault">{contactsQuery.error.message}</p>}
      {!contactsQuery.isPending && contacts.length === 0 && <p className="text-sm text-muted-foreground">This account has no contacts yet.</p>}
      {contacts.length > 0 && <DataList
        label="Contacts"
        rows={contacts}
        rowKey={contact => contact.id}
        columns={[
          { header: 'Name', cell: contact => <span className="font-medium">{contact.name}</span> },
          { header: 'Number', cell: contact => <span className="font-mono text-xs">{contact.number}</span> },
        ]}
        title={contact => contact.name}
        details={contact => <span className="font-mono">{contact.number}</span>}
        actions={contact => <RowActions label={contact.name} actions={[
          { label: 'Edit', onSelect: () => { setEditing(contact); setName(contact.name); setNumber(contact.number); setError('') } },
          { label: 'Remove', destructive: true, onSelect: () => { setError(''); setPendingRemove(contact) } },
        ]} />}
      />}
      <ConfirmDialog open={pendingRemove !== null} onOpenChange={open => { if (!open) setPendingRemove(null) }} busy={removing} error={error} title={`Remove ${pendingRemove?.name ?? 'this contact'}?`} description="They are removed from this account’s address book. Their name stops showing in call history for this account." confirmLabel="Remove contact" onConfirm={() => { if (pendingRemove) void remove(pendingRemove) }} />
    </div>
    <form className="space-y-4 border-t border-border pt-4 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0" onSubmit={event => void save(event)}>
      <p className="text-sm font-medium">{editing ? 'Edit contact' : 'Add a contact'}</p>
      <div><label htmlFor="account-contact-name" className="mb-2 block text-sm font-medium">Name</label><Input id="account-contact-name" value={name} onChange={event => setName(event.target.value)} required maxLength={80} /></div>
      <div><label htmlFor="account-contact-number" className="mb-2 block text-sm font-medium">Number</label><Input id="account-contact-number" value={number} onChange={event => setNumber(event.target.value)} inputMode="tel" required /></div>
      {error && <p role="alert" className="text-sm text-fault">{error}</p>}
      <div className="flex gap-2"><Button className="flex-1" disabled={saving || !name.trim() || !number.trim()}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Save contact'}</Button>{editing && <Button type="button" variant="outline" onClick={reset}>Cancel</Button>}</div>
    </form>
  </CardContent></Card>
}

export function UserDetailPage({ userID, viewerIsOwner, currentUserID }: { userID: string; viewerIsOwner: boolean; currentUserID: string }) {
  const navigate = useNavigate()
  const [user, setUser] = useState<UserItem | null>(null)
  const [availableRoles, setAvailableRoles] = useState<{name:string;description:string}[]>([])
  const [extensions, setExtensions] = useState<ExtensionItem[]>([])
  const [assigned, setAssigned] = useState<ExtensionItem[]>([])
  const [extensionID, setExtensionID] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [pendingUnassign, setPendingUnassign] = useState<ExtensionItem | null>(null)
  const [pendingRole, setPendingRole] = useState('')
  const queryClient = useQueryClient()

  const load = async () => {
    setError('')
    const [userResponse, extensionResponse, assignmentResponse, rolesResponse] = await Promise.all([
      gatewayFetch(`/v1/users/${userID}`, { credentials: 'same-origin' }),
      gatewayFetch('/v1/extensions', { credentials: 'same-origin' }),
      gatewayFetch(`/v1/users/${userID}/extensions`, { credentials: 'same-origin' }),
      gatewayFetch('/v1/roles/assignable', { credentials: 'same-origin' }),
    ])
    if (userResponse.status === 404) throw new Error('This user was not found or is inactive.')
    if (!userResponse.ok || !extensionResponse.ok || !assignmentResponse.ok || !rolesResponse.ok) throw new Error('You need the user management permission to view and manage this user.')
    const [nextUser, nextExtensions, nextAssigned, nextRoles] = await Promise.all([
      userResponse.json() as Promise<UserItem>,
      extensionResponse.json() as Promise<ExtensionItem[]>,
      assignmentResponse.json() as Promise<ExtensionItem[]>,
      rolesResponse.json() as Promise<{name:string;description:string}[]>,
    ])
    setUser(nextUser)
    setExtensions(nextExtensions)
    setAssigned(nextAssigned)
    setAvailableRoles(nextRoles)
  }

  useEffect(() => {
    let active = true
    setLoading(true)
    void load().catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load user details.') }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [userID])

  const updateAssignment = async (targetExtensionID: string, method: 'PUT' | 'DELETE') => {
    setBusy(true)
    setError('')
    try {
      const response = await gatewayFetch(`/v1/users/${userID}/extensions/${targetExtensionID}`, { method, credentials: 'same-origin' })
      if (!response.ok) {
        // 502 carries the reason to show, e.g. "Asterisk could not be updated, so nothing was changed; try again".
        const body = (await response.text().catch(() => '')).trim()
        throw new Error(body && !body.startsWith('<') && body.length <= 300 ? body : method === 'PUT' ? 'Could not assign this extension.' : 'Could not remove this extension.')
      }
      await load()
      if (method === 'PUT') setExtensionID('')
      return true
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update extension assignments.')
      return false
    } finally {
      setBusy(false)
    }
  }

  const confirmUnassign = async () => {
    if (!pendingUnassign) return
    if (await updateAssignment(pendingUnassign.id, 'DELETE')) setPendingUnassign(null)
  }

  const updateRole = async (role: string) => {
    if (!user || role === user.role) return
    setBusy(true); setError('')
    try {
      const response = await gatewayFetch(`/v1/users/${userID}/role`, { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }) })
      if (!response.ok) throw new Error((await response.text()) || 'Could not change this user’s role.')
      setUser({ ...user, role })
      setPendingRole('')
      toast.success(`Role changed to ${role}.`)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not change this user’s role.') }
    finally { setBusy(false) }
  }

  const chooseRole = (role: string) => {
    setError('')
    if (user && role !== user.role && roleChangeNeedsConfirmation(role, assigned.length)) setPendingRole(role)
    else void updateRole(role)
  }

  const removeUser = async () => {
    if (!user || user.id === currentUserID) return
    setBusy(true); setError('')
    try {
      await apiCall(`/v1/users/${user.id}`, { method: 'DELETE', failure: 'Could not remove this member.' })
      setRemoveOpen(false)
      await queryClient.invalidateQueries({ queryKey: ['tenantUsers'] })
      toast.success(`${user.name} removed from this tenant.`)
      navigate('/users')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not remove this member.')
      setBusy(false)
    }
  }

  return <section className="py-6">
    {loading ? <p className="text-sm text-muted-foreground">Loading user details…</p> : error && !user ? <p role="alert" className="rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p> : user && <>
      <PageHeader title={user.name} description={user.email} action={user.id !== currentUserID && <Button variant="outline" className="text-fault" disabled={busy} onClick={() => { setError(''); setRemoveOpen(true) }}>Remove from tenant</Button>} />
      {error && <p role="alert" className="mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}
      <Card className="mt-6 max-w-xl shadow-none"><CardHeader><CardTitle className="text-base">Access role</CardTitle><CardDescription>Choose what this user can see and manage in EchoPBX.</CardDescription></CardHeader><CardContent><Select value={user.role} onValueChange={chooseRole} disabled={busy}><SelectTrigger aria-label="User role"><SelectValue /></SelectTrigger><SelectContent>{availableRoles.map(role=><SelectItem key={role.name} value={role.name}>{role.name}{role.description?` — ${role.description}`:''}</SelectItem>)}</SelectContent></Select><p className="mt-3 text-xs leading-5 text-muted-foreground">A role that can no longer register extensions or place calls changes the SIP passwords on this user’s extensions and disconnects their phones.</p></CardContent></Card>
      <Card className="mt-7 shadow-none"><CardHeader><CardTitle className="text-base">Assigned extensions</CardTitle><CardDescription>Choose which internal extensions this user can use in the web phone.</CardDescription></CardHeader><CardContent>
        <ul className="divide-y divide-border">{assigned.map(extension => <li key={extension.id} className="flex items-center gap-3 py-3"><span className="font-mono text-sm">{extension.number}</span><span className="text-sm text-muted-foreground">{extension.name}</span><Button size="sm" variant="outline" className="ml-auto" disabled={busy} onClick={() => { setError(''); setPendingUnassign(extension) }}>Remove</Button></li>)}</ul>
        {!assigned.length && <p className="py-4 text-sm text-muted-foreground">No internal extension is assigned to this user.</p>}
        <div className="mt-4 flex gap-2 border-t border-border pt-4">
          <Select value={extensionID} onValueChange={setExtensionID} disabled={busy}>
            <SelectTrigger aria-label="Extension to assign" className="min-w-0 flex-1">
              <SelectValue placeholder="Choose an extension" />
            </SelectTrigger>
            <SelectContent align="start">
              {extensions.filter(extension => !assigned.some(item => item.id === extension.id)).length === 0
                ? <SelectItem value="none" disabled>No available extensions</SelectItem>
                : extensions.filter(extension => !assigned.some(item => item.id === extension.id)).map(extension => <SelectItem key={extension.id} value={extension.id}>{extension.number} · {extension.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button disabled={!extensionID || extensionID === 'none' || busy} onClick={() => void updateAssignment(extensionID, 'PUT')}>Assign</Button>
        </div>
      </CardContent></Card>
      {viewerIsOwner && <>
        <AccountAddressBook userID={userID} />
        <Card className="mt-7 shadow-none"><CardHeader><CardTitle className="text-base">Call history</CardTitle><CardDescription>Calls placed and received on this account. A saved name comes from this account’s address book.</CardDescription></CardHeader><CardContent><CallHistory paged readOnly accountID={userID} canCall={false} onCall={() => undefined} /></CardContent></Card>
      </>}
    </>}
    {user && <AlertDialog open={removeOpen} onOpenChange={open => { if (!open && !busy) setRemoveOpen(false) }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {user.name} from this tenant?</AlertDialogTitle>
          <AlertDialogDescription>Their account is kept, so they can still sign in to other tenants. Their extension assignments and address book in this tenant are removed. {removalWarning}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && <p role="alert" className="text-sm text-fault">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={busy} onClick={event => { event.preventDefault(); void removeUser() }}>{busy ? 'Removing…' : 'Remove from tenant'}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>}
    {pendingRole && <ConfirmDialog open onOpenChange={open => { if (!open) setPendingRole('') }} busy={busy} error={error} title={`Change ${user?.name ?? 'this user'}’s role to ${pendingRole}?`} description="If this role cannot register extensions and place calls, the SIP passwords on their extensions change and the phones on them disconnect, including other users’ phones on shared extensions. External phones on them need a new password." confirmLabel="Change role" onConfirm={() => void updateRole(pendingRole)} />}
    {pendingUnassign && <ConfirmDialog open onOpenChange={open => { if (!open) setPendingUnassign(null) }} busy={busy} error={error} title={`Remove extension ${pendingUnassign.number} from ${user?.name ?? 'this user'}?`} description={`The SIP passwords on extension ${pendingUnassign.number} change and its phones disconnect, including other users’ phones assigned to it. External phones on it need a new password. Other users assigned to it must have their web phone fetch its settings again.`} confirmLabel="Remove extension" onConfirm={() => void confirmUnassign()} />}
  </section>
}
