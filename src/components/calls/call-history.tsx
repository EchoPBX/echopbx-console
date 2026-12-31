import { useEffect, useState, type FormEvent } from 'react'
import { BookmarkPlus, ChevronLeft, ChevronRight, MoreHorizontal, Phone, PhoneIncoming, PhoneOutgoing } from 'lucide-react'
import { toast } from 'sonner'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ContactAvatar } from '@/components/contact-avatar'
import { DataList } from '@/components/data-list'
import { gatewayFetch } from '@/services/gateway'
import { useContacts } from '@/hooks/use-contacts'
import { callTime, partyName, resultLabel } from '@/lib/desk'
import type { CallRecordItem } from '@/types'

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

export function CallResult({ direction, disposition }: { direction: CallRecordItem['direction']; disposition: CallRecordItem['disposition'] }) {
  const className = { answered: 'border-connected/40 text-connected', missed: 'border-missed/50 text-missed', cancelled: 'text-muted-foreground', failed: 'border-fault/40 text-fault' }[disposition]
  return <Badge variant="outline" className={className}>{resultLabel(direction, disposition)}</Badge>
}

// The gateway has no result filter, so "Missed" looks through the latest calls.
const missedWindow = 100

export function CallHistory({ paged = false, canCall, callBlocked = '', onCall, accountID, readOnly = false, onSeenMissed }: { paged?: boolean; canCall: boolean; callBlocked?: string; onCall: (number: string) => void; accountID?: string; readOnly?: boolean; onSeenMissed?: () => void }) {
  const queryClient = useQueryClient()
  const pageSize = paged ? 20 : 6
  const [page, setPage] = useState(0)
  const [filter, setFilter] = useState<'all' | 'missed'>('all')
  const missedOnly = filter === 'missed'
  // The short list reads as far back as the Missed filter does, then shows the latest few.
  const wide = missedOnly || !paged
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
  const callsQuery = useQuery({
    queryKey: [accountID ? 'userCalls' : 'myCalls', accountID ?? 'self', !paged ? 'recent' : missedOnly ? 'missed' : 'page', wide ? 0 : page, from, to],
    enabled: !rangeInvalid,
    queryFn: async () => {
      const params = new URLSearchParams({ limit: String(wide ? missedWindow : pageSize), offset: String(wide ? 0 : page * pageSize) })
      if (from) params.set('from', from)
      if (to) params.set('to', to)
      const response = await gatewayFetch(`${callsBase}?${params}`, { credentials: 'same-origin', cache: 'no-store' })
      if (!response.ok) throw new Error('Could not load calls.')
      return response.json() as Promise<{ calls: CallRecordItem[]; total: number }>
    },
  })
  const contactsQuery = useContacts(accountID)
  const fetched = callsQuery.data?.calls ?? []
  const missed = fetched.filter(record => record.disposition === 'missed')
  const matching = missedOnly ? missed : fetched
  const calls = paged ? matching : matching.slice(0, pageSize)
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
      toast.success(`Saved ${name.trim()} to your address book`)
      setSaveTarget(null)
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save contact.')
    } finally {
      setSaving(false)
    }
  }
  const openSave = (numberToSave: string) => { setSaveTarget(numberToSave); setName(''); setSaveError('') }
  const actions = (record: CallRecordItem) => {
    if (record.remoteNumber === 'anonymous') return null
    const label = contactNames.get(record.remoteNumber) || record.remoteNumber
    const verb = record.disposition === 'missed' ? 'Call back' : 'Call'
    return <div className="inline-flex items-center gap-1">
      {/* aria-disabled keeps the button focusable and named; the reason is written once above the list. */}
      <Button type="button" size="sm" variant="outline" aria-label={`${verb} ${label}`} aria-disabled={!canCall} aria-describedby={canCall ? undefined : 'calls-blocked'} className="aria-disabled:opacity-50" onClick={() => { if (canCall) onCall(record.remoteNumber) }}><Phone />{verb}</Button>
      {!contactNames.has(record.remoteNumber) && <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild><Button type="button" size="icon" variant="ghost" aria-label={`More for ${label}`}><MoreHorizontal /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto"><DropdownMenuItem onSelect={() => openSave(record.remoteNumber)}><BookmarkPlus />Save to address book</DropdownMenuItem></DropdownMenuContent>
      </DropdownMenu>}
    </div>
  }
  const nameOf = (record: CallRecordItem) => record.remoteNumber === 'anonymous' ? partyName('anonymous', []) : contactNames.get(record.remoteNumber)
  const party = (record: CallRecordItem) => {
    const contactName = nameOf(record)
    return <span className={`flex items-center gap-2 ${contactName ? 'font-medium' : 'font-mono'} ${record.disposition === 'missed' ? 'font-semibold text-missed' : ''}`}><CallDirectionIcon direction={record.direction} />{contactName || record.remoteNumber}</span>
  }
  const blockedNote = !canCall && !readOnly && <p id="calls-blocked" className={paged ? 'mb-2 text-xs text-muted-foreground' : 'sr-only'}>{callBlocked || 'Connect your line to call'}.</p>
  const loadError = callsQuery.error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-fault"><span>{callsQuery.error.message}</span><Button type="button" size="sm" variant="outline" onClick={() => void callsQuery.refetch()}>Try again</Button></div>
  const namesError = contactsQuery.error && <p role="alert" className="mb-2 text-xs text-muted-foreground">Contact names could not be loaded. <button type="button" className="font-medium underline" onClick={() => void contactsQuery.refetch()}>Try again</button></p>
  const changeFilter = (value: string) => { setFilter(value as 'all' | 'missed'); setPage(0); if (value === 'missed') onSeenMissed?.() }
  const dialog = <Dialog open={saveTarget !== null} onOpenChange={open => { if (!open) setSaveTarget(null) }}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Save to address book</DialogTitle>
        <DialogDescription>This name is stored on your account for {saveTarget}.</DialogDescription>
      </DialogHeader>
      <form className="space-y-4" onSubmit={event => void save(event)}>
        <label className="block text-sm font-medium" htmlFor="contact-name">Name<Input id="contact-name" className="mt-1" value={name} placeholder="Name of the person or place" onChange={event => setName(event.target.value)} required maxLength={80} /></label>
        {saveError && <p role="alert" className="text-sm text-fault">{saveError}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setSaveTarget(null)}>Cancel</Button><Button type="submit" disabled={saving || !name.trim()}>{saving ? 'Saving…' : 'Save contact'}</Button></div>
      </form>
    </DialogContent>
  </Dialog>
  const empty = readOnly ? 'This account has no calls yet.' : 'No calls yet. A call appears here after you hang up.'
  const loadingRows = <div role="status" aria-label="Loading calls" className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
  if (!paged) {
    if (callsQuery.isPending) return loadingRows
    if (callsQuery.error) return loadError
    if (fetched.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>
    return <>
      <Tabs value={filter} onValueChange={changeFilter}>
        <TabsList className="mt-0 mb-2"><TabsTrigger value="all">All</TabsTrigger><TabsTrigger value="missed">Missed ({missed.length})</TabsTrigger></TabsList>
      </Tabs>
      {namesError}{blockedNote}
      {calls.length === 0 && <p className="text-sm text-muted-foreground">No missed calls among your latest {missedWindow}.</p>}
      <ul className="divide-y divide-border">
        {calls.map(record => <li key={record.id} className={`flex flex-wrap items-center gap-3 rounded-md px-2 py-3 ${record.disposition === 'missed' ? 'bg-missed/5' : ''}`}>
          <ContactAvatar name={nameOf(record) || record.remoteNumber} />
          <div className="min-w-0 flex-1 text-sm">
            <div className="truncate">{party(record)}</div>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">{contactNames.has(record.remoteNumber) && <span className="font-mono">{record.remoteNumber}</span>}<span>{callTime(record.startedAt)}</span>{record.disposition === 'answered' && <span className="font-mono tabular-nums">{callLength(record.startedAt, record.endedAt)}</span>}<CallResult direction={record.direction} disposition={record.disposition} /></p>
          </div>
          {!readOnly && actions(record)}
        </li>)}
      </ul>
      {dialog}
    </>
  }
  const lastShown = calls.length === 0 ? 0 : page * pageSize + calls.length
  const ready = !rangeInvalid && !callsQuery.error && !callsQuery.isPending
  return <>
    {namesError}{blockedNote}
    <Tabs value={filter} onValueChange={changeFilter}>
      <TabsList className="mt-0"><TabsTrigger value="all">All calls</TabsTrigger><TabsTrigger value="missed">Missed</TabsTrigger></TabsList>
    </Tabs>
    <div className="my-4 flex flex-wrap items-end gap-3">
      <label className="flex min-w-0 flex-1 flex-col text-sm font-medium sm:flex-none" htmlFor="history-from">From<Input id="history-from" type="date" value={fromDate} onChange={event => setFromDate(event.target.value)} className="mt-1 sm:w-44" /></label>
      <label className="flex min-w-0 flex-1 flex-col text-sm font-medium sm:flex-none" htmlFor="history-to">To<Input id="history-to" type="date" value={toDate} onChange={event => setToDate(event.target.value)} className="mt-1 sm:w-44" /></label>
      {(fromDate || toDate) && <Button type="button" variant="ghost" onClick={() => { setFromDate(''); setToDate('') }}>Clear dates</Button>}
    </div>
    {rangeInvalid && <p role="alert" className="mb-4 text-sm text-fault">The end date must be after the start date.</p>}
    {loadError}
    {!rangeInvalid && !callsQuery.error && callsQuery.isPending && loadingRows}
    {ready && calls.length === 0 && <p className="text-sm text-muted-foreground">{missedOnly ? `No missed calls among your latest ${missedWindow}.` : fromDate || toDate ? 'No calls in this date range.' : empty}</p>}
    {ready && calls.length > 0 && <DataList
      label="Calls"
      rows={calls}
      rowKey={record => record.id}
      columns={[
        { header: 'Party', cell: record => <>{party(record)}{contactNames.has(record.remoteNumber) && <p className="pl-6 font-mono text-xs text-muted-foreground">{record.remoteNumber}</p>}</> },
        { header: 'When', cell: record => <span className="text-muted-foreground">{callTime(record.startedAt)}</span> },
        { header: 'Length', cell: record => <span className="font-mono text-xs tabular-nums">{callLength(record.startedAt, record.endedAt)}</span> },
        { header: 'Result', cell: record => <CallResult direction={record.direction} disposition={record.disposition} /> },
      ]}
      title={party}
      details={record => <><span>{callTime(record.startedAt)}</span><span className="font-mono tabular-nums">{callLength(record.startedAt, record.endedAt)}</span><CallResult direction={record.direction} disposition={record.disposition} /></>}
      actions={readOnly ? undefined : actions}
    />}
    {missedOnly ? <p className="mt-4 text-sm text-muted-foreground">Missed calls among your latest {missedWindow}.</p> : <div className="mt-4 flex items-center justify-between gap-3 text-sm text-muted-foreground">
      <span>{total === 0 ? '0 calls' : `${page * pageSize + 1}–${lastShown} of ${total}`}</span>
      <div className="flex gap-1">
        <Button type="button" size="icon" variant="outline" aria-label="Previous page" disabled={page === 0 || rangeInvalid} onClick={() => setPage(current => current - 1)}><ChevronLeft /></Button>
        <Button type="button" size="icon" variant="outline" aria-label="Next page" disabled={rangeInvalid || lastShown >= total} onClick={() => setPage(current => current + 1)}><ChevronRight /></Button>
      </div>
    </div>}
    {!readOnly && dialog}
  </>
}
