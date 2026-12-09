import { useEffect, useState, type FormEvent } from 'react'
import { BookmarkPlus, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Phone, PhoneIncoming, PhoneMissed, PhoneOff, PhoneOutgoing } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { gatewayFetch } from '@/services/gateway'
import type { CallRecordItem, ContactItem } from '@/types'

const callDispositionLabel: Record<CallRecordItem['disposition'], string> = { answered: 'Answered', missed: 'Missed', cancelled: 'Cancelled', failed: 'Failed' }

export function localDayBound(value: string, end: boolean): string {
  if (!value) return ''
  const [year, month, day] = value.split('-').map(Number)
  const date = end ? new Date(year, month - 1, day + 1) : new Date(year, month - 1, day)
  return date.toISOString()
}

export function callLength(startedAt: string, endedAt: string): string {
  const seconds = Math.max(0, Math.round((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function CallDirectionIcon({ direction }: { direction: CallRecordItem['direction'] }) {
  const outgoing = direction === 'outgoing'
  const Icon = outgoing ? PhoneOutgoing : PhoneIncoming
  const label = outgoing ? 'Outgoing' : 'Incoming'
  return <span title={label} className="inline-flex text-muted-foreground"><Icon className="size-4" aria-hidden="true" /><span className="sr-only">{label}</span></span>
}

export function CallOutcomeIcon({ disposition }: { disposition: CallRecordItem['disposition'] }) {
  const outcome = {
    answered: { Icon: CircleCheck, className: 'text-connected' },
    missed: { Icon: PhoneMissed, className: 'text-signal-amber' },
    cancelled: { Icon: PhoneOff, className: 'text-muted-foreground' },
    failed: { Icon: CircleAlert, className: 'text-fault' },
  }[disposition]
  const label = callDispositionLabel[disposition]
  return <span title={label} className={`inline-flex ${outcome.className}`}><outcome.Icon className="size-4" aria-hidden="true" /><span className="sr-only">{label}</span></span>
}

export function CallHistory({ paged = false, canCall, onCall, accountID, readOnly = false }: { paged?: boolean; canCall: boolean; onCall: (number: string) => void; accountID?: string; readOnly?: boolean }) {
  const queryClient = useQueryClient()
  const pageSize = paged ? 20 : 6
  const [page, setPage] = useState(0)
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [saveTarget, setSaveTarget] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const from = paged ? localDayBound(fromDate, false) : ''
  const to = paged ? localDayBound(toDate, true) : ''
  const rangeInvalid = Boolean(from && to && from >= to)
  useEffect(() => { setPage(0) }, [fromDate, toDate])
  const callsBase = accountID ? `/v1/users/${accountID}/calls` : '/v1/me/calls'
  const contactsBase = accountID ? `/v1/users/${accountID}/contacts` : '/v1/me/contacts'
  const callsQuery = useQuery({
    queryKey: [accountID ? 'userCalls' : 'myCalls', accountID ?? 'self', paged ? 'page' : 'recent', page, from, to],
    enabled: !rangeInvalid,
    queryFn: async () => {
      const params = new URLSearchParams({ limit: String(pageSize), offset: String(paged ? page * pageSize : 0) })
      if (from) params.set('from', from)
      if (to) params.set('to', to)
      const response = await gatewayFetch(`${callsBase}?${params}`, { credentials: 'same-origin', cache: 'no-store' })
      if (!response.ok) throw new Error('Could not load calls.')
      return response.json() as Promise<{ calls: CallRecordItem[]; total: number }>
    },
  })
  const contactsQuery = useQuery({
    queryKey: [accountID ? 'userContacts' : 'myContacts', accountID ?? 'self'],
    queryFn: async () => {
      const response = await gatewayFetch(contactsBase, { credentials: 'same-origin', cache: 'no-store' })
      if (!accountID && response.status === 403) return []
      if (!response.ok) throw new Error('Could not load the address book.')
      return response.json() as Promise<ContactItem[]>
    },
  })
  const calls = callsQuery.data?.calls ?? []
  const total = callsQuery.data?.total ?? 0
  const contactNames = new Map((contactsQuery.data ?? []).map(contact => [contact.number, contact.name]))
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!saveTarget) return
    setSaving(true)
    setSaveError('')
    try {
      const response = await gatewayFetch('/v1/me/contacts', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.trim(), number: saveTarget }) })
      if (!response.ok) throw new Error((await response.text()) || 'Could not save contact.')
      await queryClient.invalidateQueries({ queryKey: ['myContacts'] })
      setSaveTarget(null)
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save contact.')
    } finally {
      setSaving(false)
    }
  }
  const openSave = (numberToSave: string) => { setSaveTarget(numberToSave); setName(contactNames.get(numberToSave) || numberToSave); setSaveError('') }
  const actions = (record: CallRecordItem) => <>
    {!contactNames.has(record.remoteNumber) && <Button type="button" size="icon" variant="ghost" aria-label={`Save ${record.remoteNumber}`} title="Save to address book" onClick={() => openSave(record.remoteNumber)}><BookmarkPlus className="size-4" /></Button>}
    <Button type="button" size="icon" variant="ghost" aria-label={`Call ${contactNames.get(record.remoteNumber) || record.remoteNumber}`} title="Call" disabled={!canCall} onClick={() => onCall(record.remoteNumber)}><Phone className="size-4" /></Button>
  </>
  const dialog = <Dialog open={saveTarget !== null} onOpenChange={open => { if (!open) setSaveTarget(null) }}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Save to address book</DialogTitle>
        <DialogDescription>This name is stored on your account for {saveTarget}.</DialogDescription>
      </DialogHeader>
      <form className="space-y-4" onSubmit={event => void save(event)}>
        <label className="block text-sm font-medium" htmlFor="contact-name">Name<Input id="contact-name" className="mt-1" value={name} onChange={event => setName(event.target.value)} required maxLength={80} /></label>
        {saveError && <p role="alert" className="text-sm text-fault">{saveError}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setSaveTarget(null)}>Cancel</Button><Button type="submit" disabled={saving || !name.trim()}>{saving ? 'Saving…' : 'Save contact'}</Button></div>
      </form>
    </DialogContent>
  </Dialog>
  if (!paged) {
    if (callsQuery.isPending) return <p className="text-sm text-muted-foreground">Loading calls…</p>
    if (callsQuery.error) return <p role="alert" className="text-sm text-fault">{callsQuery.error.message}</p>
    if (calls.length === 0) return <p className="text-sm text-muted-foreground">{readOnly ? 'This account has no calls yet.' : 'No calls yet. A call appears here after you hang up.'}</p>
    return <>
      <ul className="divide-y divide-border">
        {calls.map(record => {
          const contactName = contactNames.get(record.remoteNumber)
          return <li key={record.id} className="flex items-center gap-3 py-3">
            <CallDirectionIcon direction={record.direction} />
            <div className="min-w-0 flex-1">
              <p className={contactName ? 'truncate text-sm font-medium' : 'truncate font-mono text-sm'}>{contactName || record.remoteNumber}</p>
              <p className="text-xs text-muted-foreground">{contactName ? `${record.remoteNumber} · ` : ''}{new Date(record.startedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
            </div>
            <CallOutcomeIcon disposition={record.disposition} />
            {!readOnly && actions(record)}
          </li>
        })}
      </ul>
      {dialog}
    </>
  }
  const lastShown = calls.length === 0 ? 0 : page * pageSize + calls.length
  return <>
    <div className="mb-4 flex flex-wrap items-end gap-3">
      <label className="text-sm font-medium" htmlFor="history-from">From<Input id="history-from" type="date" value={fromDate} onChange={event => setFromDate(event.target.value)} className="mt-1 w-40" /></label>
      <label className="text-sm font-medium" htmlFor="history-to">To<Input id="history-to" type="date" value={toDate} onChange={event => setToDate(event.target.value)} className="mt-1 w-40" /></label>
      {(fromDate || toDate) && <Button type="button" variant="ghost" onClick={() => { setFromDate(''); setToDate('') }}>Clear dates</Button>}
    </div>
    {rangeInvalid && <p role="alert" className="mb-4 text-sm text-fault">The end date must be after the start date.</p>}
    {callsQuery.error && <p role="alert" className="mb-4 text-sm text-fault">{callsQuery.error.message}</p>}
    {!rangeInvalid && !callsQuery.error && callsQuery.isPending && <p className="text-sm text-muted-foreground">Loading calls…</p>}
    {!rangeInvalid && !callsQuery.error && !callsQuery.isPending && calls.length === 0 ? <p className="text-sm text-muted-foreground">{fromDate || toDate ? 'No calls in this date range.' : readOnly ? 'This account has no calls yet.' : 'No calls yet. A call appears here after you hang up.'}</p> : !rangeInvalid && !callsQuery.error && !callsQuery.isPending && <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead><tr className="border-b text-xs text-muted-foreground"><th className="pb-3 font-medium"><span className="sr-only">Direction</span></th><th className="pb-3 font-medium">Party</th><th className="pb-3 font-medium">When</th><th className="pb-3 font-medium">Length</th><th className="pb-3 font-medium"><span className="sr-only">Result</span></th>{!readOnly && <th className="pb-3 text-right font-medium"><span className="sr-only">Actions</span></th>}</tr></thead>
        <tbody className="divide-y divide-border">{calls.map(record => {
          const contactName = contactNames.get(record.remoteNumber)
          return <tr key={record.id}>
            <td className="py-3 pr-3"><CallDirectionIcon direction={record.direction} /></td>
            <td className="py-3"><p className={contactName ? 'font-medium' : 'font-mono'}>{contactName || record.remoteNumber}</p>{contactName && <p className="font-mono text-xs text-muted-foreground">{record.remoteNumber}</p>}</td>
            <td className="py-3 text-muted-foreground">{new Date(record.startedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
            <td className="py-3 font-mono text-xs tabular-nums">{callLength(record.startedAt, record.endedAt)}</td>
            <td className="py-3"><CallOutcomeIcon disposition={record.disposition} /></td>
            {!readOnly && <td className="py-3 text-right"><div className="inline-flex items-center justify-end">{actions(record)}</div></td>}
          </tr>
        })}</tbody>
      </table>
    </div>}
    <div className="mt-4 flex items-center justify-between gap-3 text-sm text-muted-foreground">
      <span>{total === 0 ? '0 calls' : `${page * pageSize + 1}–${lastShown} of ${total}`}</span>
      <div className="flex gap-1">
        <Button type="button" size="icon" variant="outline" aria-label="Previous page" disabled={page === 0 || rangeInvalid} onClick={() => setPage(current => current - 1)}><ChevronLeft className="size-4" /></Button>
        <Button type="button" size="icon" variant="outline" aria-label="Next page" disabled={rangeInvalid || lastShown >= total} onClick={() => setPage(current => current + 1)}><ChevronRight className="size-4" /></Button>
      </div>
    </div>
    {!readOnly && dialog}
  </>
}

