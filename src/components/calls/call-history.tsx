import { useEffect, useState, type FormEvent } from 'react'
import { BookmarkPlus, ChevronLeft, ChevronRight, Phone, PhoneIncoming, PhoneOutgoing } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { DataList } from '@/components/data-list'
import { DisabledHint } from '@/components/disabled-hint'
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

export function CallResult({ disposition }: { disposition: CallRecordItem['disposition'] }) {
  const className = { answered: 'border-connected/40 text-connected', missed: 'border-missed/50 text-missed', cancelled: 'text-muted-foreground', failed: 'border-fault/40 text-fault' }[disposition]
  return <Badge variant="outline" className={className}>{callDispositionLabel[disposition]}</Badge>
}

const callTime = (value: string) => new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

// The gateway has no result filter, so "Missed" looks through the latest calls.
const missedWindow = 100

export function CallHistory({ paged = false, canCall, callBlocked = '', onCall, accountID, readOnly = false }: { paged?: boolean; canCall: boolean; callBlocked?: string; onCall: (number: string) => void; accountID?: string; readOnly?: boolean }) {
  const queryClient = useQueryClient()
  const pageSize = paged ? 20 : 6
  const [page, setPage] = useState(0)
  const [filter, setFilter] = useState<'all' | 'missed'>('all')
  const missedOnly = paged && filter === 'missed'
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
    queryKey: [accountID ? 'userCalls' : 'myCalls', accountID ?? 'self', missedOnly ? 'missed' : paged ? 'page' : 'recent', missedOnly ? 0 : page, from, to],
    enabled: !rangeInvalid,
    queryFn: async () => {
      const params = new URLSearchParams({ limit: String(missedOnly ? missedWindow : pageSize), offset: String(paged && !missedOnly ? page * pageSize : 0) })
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
  const fetched = callsQuery.data?.calls ?? []
  const calls = missedOnly ? fetched.filter(record => record.disposition === 'missed') : fetched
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
  const actions = (record: CallRecordItem) => <div className="inline-flex items-center gap-1">
    {!contactNames.has(record.remoteNumber) && <Tooltip>
      <TooltipTrigger asChild><Button type="button" size="icon" variant="ghost" aria-label={`Save ${record.remoteNumber}`} onClick={() => openSave(record.remoteNumber)}><BookmarkPlus /></Button></TooltipTrigger>
      <TooltipContent>Save to address book</TooltipContent>
    </Tooltip>}
    {canCall
      ? <Tooltip>
        <TooltipTrigger asChild><Button type="button" size="icon" variant="ghost" aria-label={`Call ${contactNames.get(record.remoteNumber) || record.remoteNumber}`} onClick={() => onCall(record.remoteNumber)}><Phone /></Button></TooltipTrigger>
        <TooltipContent>Call</TooltipContent>
      </Tooltip>
      : <DisabledHint reason={callBlocked || 'Register a line to call'}><Button type="button" size="icon" variant="ghost" disabled aria-label={`Call ${contactNames.get(record.remoteNumber) || record.remoteNumber}`}><Phone /></Button></DisabledHint>}
  </div>
  const party = (record: CallRecordItem) => {
    const contactName = contactNames.get(record.remoteNumber)
    return <span className={`flex items-center gap-2 ${contactName ? 'font-medium' : 'font-mono'}`}><CallDirectionIcon direction={record.direction} />{contactName || record.remoteNumber}</span>
  }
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
  const empty = readOnly ? 'This account has no calls yet.' : 'No calls yet. A call appears here after you hang up.'
  const loadingRows = <div role="status" aria-label="Loading calls" className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
  if (!paged) {
    if (callsQuery.isPending) return loadingRows
    if (callsQuery.error) return <p role="alert" className="text-sm text-fault">{callsQuery.error.message}</p>
    if (calls.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>
    return <>
      <ul className="divide-y divide-border">
        {calls.map(record => <li key={record.id} className="flex items-center gap-3 py-3">
          <div className="min-w-0 flex-1 text-sm">
            <div className="truncate">{party(record)}</div>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">{contactNames.has(record.remoteNumber) && <span className="font-mono">{record.remoteNumber}</span>}<span>{callTime(record.startedAt)}</span><CallResult disposition={record.disposition} /></p>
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
    <Tabs value={filter} onValueChange={value => { setFilter(value as 'all' | 'missed'); setPage(0) }}>
      <TabsList className="mt-0"><TabsTrigger value="all">All calls</TabsTrigger><TabsTrigger value="missed">Missed</TabsTrigger></TabsList>
    </Tabs>
    <div className="my-4 flex flex-wrap items-end gap-3">
      <label className="flex min-w-0 flex-1 flex-col text-sm font-medium sm:flex-none" htmlFor="history-from">From<Input id="history-from" type="date" value={fromDate} onChange={event => setFromDate(event.target.value)} className="mt-1 sm:w-44" /></label>
      <label className="flex min-w-0 flex-1 flex-col text-sm font-medium sm:flex-none" htmlFor="history-to">To<Input id="history-to" type="date" value={toDate} onChange={event => setToDate(event.target.value)} className="mt-1 sm:w-44" /></label>
      {(fromDate || toDate) && <Button type="button" variant="ghost" onClick={() => { setFromDate(''); setToDate('') }}>Clear dates</Button>}
    </div>
    {rangeInvalid && <p role="alert" className="mb-4 text-sm text-fault">The end date must be after the start date.</p>}
    {callsQuery.error && <p role="alert" className="mb-4 text-sm text-fault">{callsQuery.error.message}</p>}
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
        { header: 'Result', cell: record => <CallResult disposition={record.disposition} /> },
      ]}
      title={party}
      details={record => <><span>{callTime(record.startedAt)}</span><span className="font-mono tabular-nums">{callLength(record.startedAt, record.endedAt)}</span><CallResult disposition={record.disposition} /></>}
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
