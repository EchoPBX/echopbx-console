import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { gatewayFetch } from '@/services/gateway'
import { toast } from 'sonner'
import type { ContactItem } from '@/types'

export function AddressBookPage({ canCall, onCall }: { canCall: boolean; onCall: (number: string) => void }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [number, setNumber] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [pendingRemove, setPendingRemove] = useState<ContactItem | null>(null)
  const [removing, setRemoving] = useState(false)
  const [removeError, setRemoveError] = useState('')
  const contactsQuery = useQuery({
    queryKey: ['myContacts'],
    queryFn: async () => {
      const response = await gatewayFetch('/v1/me/contacts', { credentials: 'same-origin', cache: 'no-store' })
      if (!response.ok) throw new Error('Could not load the address book.')
      return response.json() as Promise<ContactItem[]>
    },
  })
  const contacts = contactsQuery.data ?? []
  const save = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const response = await gatewayFetch('/v1/me/contacts', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.trim(), number: number.trim() }) })
      if (!response.ok) throw new Error((await response.text()) || 'Could not save contact.')
      setName('')
      setNumber('')
      toast.success('Contact saved.')
      await queryClient.invalidateQueries({ queryKey: ['myContacts'] })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save contact.')
    } finally {
      setSaving(false)
    }
  }
  const remove = async (contact: ContactItem) => {
    setRemoving(true)
    setRemoveError('')
    try {
      const response = await gatewayFetch(`/v1/me/contacts/${contact.id}`, { method: 'DELETE', credentials: 'same-origin' })
      if (!response.ok) throw new Error('Could not remove contact.')
      setPendingRemove(null)
      toast.success(`${contact.name} removed.`)
      await queryClient.invalidateQueries({ queryKey: ['myContacts'] })
    } catch (failure) {
      setRemoveError(failure instanceof Error ? failure.message : 'Could not remove contact.')
    } finally {
      setRemoving(false)
    }
  }
  return <section className="py-8">
    <h1 className="text-3xl font-semibold tracking-tight">Address book</h1>
    <p className="mt-2 max-w-xl text-sm text-muted-foreground">Names and numbers saved on your account. A saved name is shown in your call history.</p>
    <div className="mt-7 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <Card className="shadow-none"><CardHeader><CardTitle className="text-base">Contacts</CardTitle><CardDescription>A saved name is shown wherever that number appears in your call history.</CardDescription></CardHeader><CardContent>
        {contactsQuery.isPending && <p className="text-sm text-muted-foreground">Loading contacts…</p>}
        {contactsQuery.error && <p role="alert" className="text-sm text-fault">{contactsQuery.error.message}</p>}
        {!contactsQuery.isPending && contacts.length === 0 && <p className="text-sm text-muted-foreground">No contacts yet.</p>}
        {contacts.length > 0 && <ul className="divide-y divide-border">{contacts.map(contact => <li key={contact.id} className="flex flex-wrap items-center gap-3 py-3">
          <div className="min-w-0 flex-1"><p className="text-sm font-medium">{contact.name}</p><p className="font-mono text-xs text-muted-foreground">{contact.number}</p></div>
          <Button type="button" size="sm" disabled={!canCall} onClick={() => onCall(contact.number)}>Call</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => { setRemoveError(''); setPendingRemove(contact) }}>Remove</Button>
        </li>)}</ul>}
      </CardContent></Card>
      <ConfirmDialog open={pendingRemove !== null} onOpenChange={open => { if (!open) setPendingRemove(null) }} busy={removing} error={removeError} title={`Remove ${pendingRemove?.name ?? 'this contact'}?`} description="The name and number are removed from your address book. Past calls keep their numbers but lose the saved name." confirmLabel="Remove contact" onConfirm={() => { if (pendingRemove) void remove(pendingRemove) }} />
      <Card className="shadow-none"><CardHeader><CardTitle className="text-base">Add a contact</CardTitle><CardDescription>Saving the same number again updates its name.</CardDescription></CardHeader><CardContent>
        <form className="space-y-4" onSubmit={event => void save(event)}>
          <div><label htmlFor="address-book-name" className="mb-2 block text-sm font-medium">Name</label><Input id="address-book-name" value={name} onChange={event => setName(event.target.value)} required maxLength={80} /></div>
          <div><label htmlFor="address-book-number" className="mb-2 block text-sm font-medium">Number</label><Input id="address-book-number" value={number} onChange={event => setNumber(event.target.value)} inputMode="tel" required /></div>
          {error && <p role="alert" className="text-sm text-fault">{error}</p>}
          <Button className="w-full" disabled={saving || !name.trim() || !number.trim()}>{saving ? 'Saving…' : 'Save contact'}</Button>
        </form>
      </CardContent></Card>
    </div>
  </section>
}
