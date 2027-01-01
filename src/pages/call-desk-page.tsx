import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { BellIcon, ChevronDown, Clock3, PhoneCall, PhoneIncoming, PhoneMissed, Phone, Volume2 } from 'lucide-react'
import { CallHistory } from '@/components/calls/call-history'
import { MyQueuesPanel } from '@/components/phone/queue-toggle'
import { ContactAvatar } from '@/components/contact-avatar'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { deskSummary, greeting, matchContacts, talkTime, type SystemHealth } from '@/lib/desk'
import { normalizeDialNumber } from '@/lib/softphone'
import { gatewayFetch } from '@/services/gateway'
import type { CallRecordItem, ContactItem, ExtensionItem } from '@/types'

export type DeskPhone = {
  /** The line's state in a word, and the headline that goes with it. */
  status: string
  headline: string
  tone: 'ready' | 'busy' | 'ringing' | 'down' | 'idle'
  line: ExtensionItem | undefined
  lines: ExtensionItem[]
  onSelectLine: (id: string) => void
  /** Why there is no line, when there is none. */
  noLine: 'loading' | 'failed' | 'unassigned' | 'pending' | 'no-web-phone' | ''
  onRetry: () => void
  message: string
  ready: boolean
  connecting: boolean
  lost: boolean
  onConnect: () => void
  onOpen: () => void
  /** The panel is showing the dialer, so the desk does not repeat it. */
  panelOpen: boolean
  soundBlocked: boolean
  onUnlockSound: () => void
}

type DialProps = {
  canCall: boolean
  callBlocked: string
  onCall: (number: string) => void
  number: string
  setNumber: (value: string) => void
  contacts: ContactItem[]
}

const noLineCopy = {
  failed: 'Your lines could not be loaded.',
  unassigned: 'No extension is assigned to you yet. Ask an administrator.',
  pending: 'Your extension is still being set up. Ask an administrator if this does not change.',
  'no-web-phone': 'The web phone is off for your extension. Ask an administrator to turn it on.',
}

const systemCopy: Record<SystemHealth, { label: string; dot: string }> = {
  ok: { label: 'All systems working', dot: 'bg-emerald-300' },
  degraded: { label: 'Some calls may not work right now', dot: 'bg-signal-amber' },
  down: { label: 'System unavailable', dot: 'bg-red-300' },
  checking: { label: 'Checking the system…', dot: 'bg-slate-300' },
}

const lineDots = { ready: 'bg-emerald-300', busy: 'bg-emerald-300', ringing: 'bg-signal-amber motion-safe:animate-pulse', down: 'bg-red-300', idle: 'bg-slate-300' }
const onDark = 'border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white'

export function CallDeskPage({ userName, system, canSeeCalls, canOpenAddressBook, phone, onSeenMissed, ...dial }: DialProps & {
  userName: string
  system: SystemHealth
  canSeeCalls: boolean
  canOpenAddressBook: boolean
  phone: DeskPhone | null
  onSeenMissed: () => void
}) {
  return <section className="@container space-y-6 py-6">
    <h1 className="sr-only">Call desk</h1>

    <div className="relative isolate overflow-hidden rounded-3xl bg-linear-to-br from-control-room via-panel-slate to-connected p-6 text-white @2xl:p-8">
      <div aria-hidden="true" className="absolute -top-32 -right-24 -z-10 size-96 rounded-full border border-white/10 shadow-[0_0_0_40px_rgba(255,255,255,0.04),0_0_0_80px_rgba(255,255,255,0.025)]" />
      <div aria-hidden="true" className="absolute -bottom-28 left-1/4 -z-10 size-72 rounded-full bg-signal-amber/25 blur-3xl" />
      <div className={`grid items-center gap-8 ${phone && !phone.panelOpen ? '@3xl:grid-cols-[minmax(0,1fr)_24rem]' : ''}`}>
        <div className="space-y-4">
          <p role="status" className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm font-medium"><span aria-hidden="true" className={`size-2 rounded-full ${systemCopy[system].dot}`} />{systemCopy[system].label}</p>
          <div>
            <p className="text-sm text-slate-200">{greeting(new Date())}{userName && `, ${userName}`}</p>
            <h2 className="mt-1 text-3xl font-semibold tracking-tight text-balance @2xl:text-4xl">{system === 'down' ? 'EchoPBX is unavailable' : phone?.headline ?? 'Your call desk'}</h2>
          </div>
          {phone ? <Line phone={phone} />
            : <p className="max-w-md text-sm text-slate-200">Your role cannot connect the web phone, so this browser cannot make or receive calls. Ask an administrator.</p>}
        </div>
        {phone && !phone.panelOpen && <Dialer {...dial} />}
      </div>
    </div>

    {canSeeCalls && <Today />}

    <MyQueuesPanel />

    <div className="grid items-start gap-6 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
      <Card className="min-w-0 shadow-none">
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <h2 className="text-base font-semibold">Recent calls</h2>
          {canSeeCalls && <Link className="inline-flex items-center text-sm font-medium text-connected hover:underline pointer-coarse:min-h-11" to="/history">All calls</Link>}
        </CardHeader>
        <CardContent>
          {canSeeCalls ? <CallHistory canCall={dial.canCall} callBlocked={dial.callBlocked} onCall={dial.onCall} onSeenMissed={onSeenMissed} /> : <p className="text-sm text-muted-foreground">Call history appears here for accounts that can use the phone.</p>}
        </CardContent>
      </Card>

      <div className="space-y-4">
        {canOpenAddressBook && <QuickDial contacts={dial.contacts} canCall={dial.canCall} callBlocked={dial.callBlocked} onCall={dial.onCall} />}
        <PhoneHelp />
      </div>
    </div>
  </section>
}

function Line({ phone }: { phone: DeskPhone }) {
  const [permission, setPermission] = useState(() => typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-3">
      <span className="inline-flex items-center gap-2 text-sm font-medium"><span aria-hidden="true" className={`size-2.5 rounded-full ${lineDots[phone.tone]}`} />{phone.status}</span>
      {phone.lines.length > 1
        ? <Select value={phone.line?.id} onValueChange={phone.onSelectLine}>
          <SelectTrigger aria-label="Line" className="border-white/25 bg-white/10 text-white [&_svg]:text-white"><SelectValue /></SelectTrigger>
          <SelectContent position="popper">{phone.lines.map(line => <SelectItem key={line.id} value={line.id}>{line.number} · {line.name}</SelectItem>)}</SelectContent>
        </Select>
        : phone.line && <span className="truncate text-sm text-slate-200">{phone.line.number} · {phone.line.name}</span>}
    </div>
    {phone.noLine === 'loading' && <Skeleton role="status" aria-label="Loading your line" className="h-5 w-48 bg-white/20" />}
    {phone.noLine && phone.noLine !== 'loading' && <p className="max-w-md text-sm text-slate-200">{noLineCopy[phone.noLine]}</p>}
    {phone.message && <p role="alert" className="max-w-md rounded-lg bg-black/30 px-3 py-2 text-sm text-red-100">{phone.message}</p>}
    <div className="flex flex-wrap gap-2 empty:hidden">
      {phone.noLine === 'failed' && <Button type="button" variant="outline" className={onDark} onClick={phone.onRetry}>Try again</Button>}
      {phone.line && (phone.ready
        ? !phone.panelOpen && <Button type="button" variant="outline" className={onDark} onClick={phone.onOpen}><Phone />Open phone</Button>
        : <Button type="button" size="lg" className="bg-signal-amber text-control-room hover:bg-signal-amber/90" disabled={phone.connecting} onClick={phone.onConnect}><PhoneCall />{phone.connecting ? 'Connecting…' : phone.lost ? 'Reconnect' : 'Connect phone'}</Button>)}
      {phone.ready && phone.soundBlocked && <Button type="button" variant="outline" className={onDark} onClick={phone.onUnlockSound}><Volume2 />Click to enable ringing</Button>}
      {phone.ready && !phone.panelOpen && permission === 'default' && <Button type="button" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={() => void Notification.requestPermission().then(setPermission)}><BellIcon />Notify me about calls</Button>}
    </div>
  </div>
}

function Dialer({ canCall, callBlocked, onCall, number, setNumber, contacts }: DialProps) {
  const [problem, setProblem] = useState('')
  const byName = /\p{L}/u.test(number)
  const matches = matchContacts(number, contacts).filter(contact => contact.number !== number.trim())
  const change = (value: string) => { setNumber(value.slice(0, 80)); setProblem('') }
  const dial = (event: FormEvent) => {
    event.preventDefault()
    if (!canCall || !number.trim()) return
    const destination = byName ? (matches.length === 1 ? matches[0].number : '') : normalizeDialNumber(number)
    if (destination) return onCall(destination)
    setProblem(byName ? (matches.length ? 'More than one contact matches. Pick one below.' : 'No contact has that name.') : 'Enter 2 to 32 digits. You can use * and #, and + at the start.')
  }
  return <form onSubmit={dial} className="space-y-3 rounded-2xl bg-card p-5 text-foreground shadow-xl">
    <label htmlFor="desk-number" className="block text-sm font-semibold">Who do you want to call?</label>
    <Input id="desk-number" aria-describedby="desk-number-help" aria-keyshortcuts="/" autoComplete="off" placeholder="Number or name" className="h-12 text-lg pointer-coarse:h-12" value={number} onChange={event => change(event.target.value)} />
    {matches.length > 0 && <ul aria-label="Matching contacts" className="space-y-1">
      {matches.map(contact => <li key={contact.id}>
        <Button type="button" variant="ghost" className="h-auto w-full justify-start gap-3 py-1.5" onClick={() => change(contact.number)}>
          <ContactAvatar name={contact.name} className="size-8" /><span className="truncate font-medium">{contact.name}</span><span className="ml-auto font-mono text-muted-foreground">{contact.number}</span>
        </Button>
      </li>)}
    </ul>}
    <Button type="submit" size="lg" className="h-11 w-full bg-connected text-white hover:bg-connected/90" disabled={!canCall || !number.trim()}><PhoneCall />Call</Button>
    <p id="desk-number-help" role={problem ? 'alert' : undefined} className={`text-center text-xs ${problem ? 'text-fault' : 'text-muted-foreground'}`}>{problem || (canCall ? 'Press Enter to call.' : `${callBlocked}.`)}</p>
  </form>
}

function Today() {
  const query = useQuery({
    queryKey: ['myCalls', 'today', new Date().toDateString()],
    queryFn: async () => {
      const from = new Date(new Date().setHours(0, 0, 0, 0)).toISOString()
      const response = await gatewayFetch(`/v1/me/calls?limit=100&offset=0&from=${encodeURIComponent(from)}`)
      if (!response.ok) throw new Error('Could not load calls.')
      return response.json() as Promise<{ calls: CallRecordItem[]; total: number }>
    },
  })
  if (query.error) return null
  const summary = query.data && deskSummary(query.data.calls)
  const tiles = [
    { label: 'Calls today', value: query.data?.total, Icon: PhoneCall, tint: 'bg-sky-100 text-sky-800' },
    { label: 'Answered', value: summary?.answered, Icon: PhoneIncoming, tint: 'bg-connected/15 text-connected' },
    { label: 'Missed', value: summary?.missed, Icon: PhoneMissed, tint: 'bg-signal-amber/25 text-missed' },
    { label: 'Time talking', value: summary && talkTime(summary.seconds), Icon: Clock3, tint: 'bg-violet-100 text-violet-800' },
  ]
  return <dl aria-label="Today" className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
    {tiles.map(({ label, value, Icon, tint }) => <Card key={label} className="py-4 shadow-none">
      <CardContent className="flex items-center gap-3 px-4">
        <span aria-hidden="true" className={`grid size-11 shrink-0 place-items-center rounded-2xl ${tint}`}><Icon className="size-5" /></span>
        <div className="min-w-0"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-2xl font-semibold tabular-nums">{value ?? <Skeleton className="h-7 w-10" />}</dd></div>
      </CardContent>
    </Card>)}
  </dl>
}

function QuickDial({ contacts, canCall, callBlocked, onCall }: Pick<DialProps, 'contacts' | 'canCall' | 'callBlocked' | 'onCall'>) {
  return <Card className="shadow-none">
    <CardHeader className="flex flex-row items-center justify-between gap-4">
      <h2 className="text-base font-semibold">Quick dial</h2>
      <Link className="inline-flex items-center text-sm font-medium text-connected hover:underline pointer-coarse:min-h-11" to="/address-book">Address book</Link>
    </CardHeader>
    <CardContent>
      {contacts.length === 0 ? <p className="text-sm text-muted-foreground">Save people in your address book to call them from here with one click.</p>
        : <ul className="grid grid-cols-2 gap-2">
          {contacts.slice(0, 8).map(contact => <li key={contact.id} className="min-w-0">
            <Button type="button" variant="outline" className="h-auto w-full flex-col gap-1.5 rounded-2xl py-3 aria-disabled:opacity-60" aria-label={`Call ${contact.name}`} aria-disabled={!canCall} title={canCall ? undefined : callBlocked} onClick={() => { if (canCall) onCall(contact.number) }}>
              <ContactAvatar name={contact.name} />
              <span className="w-full truncate text-sm font-medium">{contact.name}</span>
              <span className="font-mono text-xs text-muted-foreground">{contact.number}</span>
            </Button>
          </li>)}
        </ul>}
    </CardContent>
  </Card>
}

function PhoneHelp() {
  return <Collapsible>
    <CollapsibleTrigger asChild><Button type="button" variant="ghost" className="group w-full justify-between">Phone help and shortcuts<ChevronDown className="transition-transform group-data-[state=open]:rotate-180" /></Button></CollapsibleTrigger>
    <CollapsibleContent className="px-3 pt-2 text-sm text-muted-foreground">
      <p>Connect your line to make and receive calls in this browser. Keep this tab open: closing it disconnects the phone.</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {[['/', 'Go to the dialer'], ['Alt Shift A', 'Answer'], ['Alt Shift H', 'Hang up or decline'], ['Alt Shift M', 'Mute or unmute'], ['Alt Shift P', 'Hold or resume'], ['Alt Shift T', 'Transfer']].map(([key, action]) => <div key={key} className="contents"><dt><kbd className="font-mono text-xs">{key}</kbd></dt><dd>{action}</dd></div>)}
      </dl>
    </CollapsibleContent>
  </Collapsible>
}
