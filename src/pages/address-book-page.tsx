import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { DataList } from '@/components/data-list'
import { DisabledHint } from '@/components/disabled-hint'
import { PageHeader } from '@/components/page-header'
import { RowActions } from '@/components/row-actions'
import { Input } from '@/components/ui/input'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { gatewayFetch } from '@/services/gateway'
import { toast } from 'sonner'
import type { ContactItem } from '@/types'

export function AddressBookPage({ canCall, callBlocked, onCall }: { canCall: boolean; callBlocked: string; onCall: (number: string) => void }) {
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)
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
      setAdding(false)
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
  return <section className="py-6">
    <PageHeader title="Address book" description="Saved names replace numbers in your call history." action={<Button onClick={() => { setError(''); setAdding(true) }}>Add contact</Button>} />
    <Card className="mt-6 shadow-none"><CardContent>
      {contactsQuery.isPending && <div role="status" aria-label="Loading contacts" className="space-y-3"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>}
      {contactsQuery.error && <p role="alert" className="text-sm text-fault">{contactsQuery.error.message}</p>}
      {!contactsQuery.isPending && contacts.length === 0 && <p className="py-6 text-sm text-muted-foreground">No contacts yet. Add one, or save a number from your call history.</p>}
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
        actions={contact => <div className="inline-flex items-center gap-1">
          <DisabledHint reason={callBlocked}><Button type="button" size="sm" variant="outline" disabled={!canCall} onClick={() => onCall(contact.number)}>Call</Button></DisabledHint>
          <RowActions label={contact.name} actions={[{ label: 'Remove', destructive: true, onSelect: () => { setRemoveError(''); setPendingRemove(contact) } }]} />
        </div>}
      />}
    </CardContent></Card>
    <ConfirmDialog open={pendingRemove !== null} onOpenChange={open => { if (!open) setPendingRemove(null) }} busy={removing} error={removeError} title={`Remove ${pendingRemove?.name ?? 'this contact'}?`} description="The name and number are removed from your address book. Past calls keep their numbers but lose the saved name." confirmLabel="Remove contact" onConfirm={() => { if (pendingRemove) void remove(pendingRemove) }} />
    <Sheet open={adding} onOpenChange={open => { if (!saving) setAdding(open) }}>
      <SheetContent className="overflow-y-auto">
        <SheetHeader className="pr-16">
          <SheetTitle>Add contact</SheetTitle>
          <SheetDescription>Saving a number again updates its name.</SheetDescription>
        </SheetHeader>
        <form className="space-y-4 px-6 pb-6" onSubmit={event => void save(event)}>
          <div><label htmlFor="address-book-name" className="mb-2 block text-sm font-medium">Name</label><Input id="address-book-name" value={name} onChange={event => setName(event.target.value)} required maxLength={80} /></div>
          <div><label htmlFor="address-book-number" className="mb-2 block text-sm font-medium">Number</label><Input id="address-book-number" value={number} onChange={event => setNumber(event.target.value)} inputMode="tel" required /></div>
          {error && <p role="alert" className="text-sm text-fault">{error}</p>}
          <Button className="w-full" disabled={saving || !name.trim() || !number.trim()}>{saving ? 'Saving…' : 'Save contact'}</Button>
        </form>
      </SheetContent>
    </Sheet>
  </section>
}
