import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Cable, ChevronDown, Globe, Plus, Router } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FxoLineForm, type LineSaved } from '@/components/fxo-line-form'
import { CarrierForm } from '@/components/outside-lines/carrier-form'
import { GatewayForm } from '@/components/outside-lines/gateway-form'
import { GatewayPanel } from '@/components/outside-lines/gateway-panel'
import { LineDetails } from '@/components/outside-lines/line-details'
import { PageHeader } from '@/components/page-header'
import { RowActions } from '@/components/row-actions'
import { SipPasswordDialog } from '@/components/sip-password-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import type { CallFlow } from '@/lib/flows'
import { currentStatuses, gatewaySetup, isLine, lineDestination } from '@/lib/lines'
import { useSession } from '@/lib/session'
import { gatewayFetch } from '@/services/gateway'
import type { GatewayItem, LineStatus, SipAccount, SIPTrunkItem } from '@/types'

type Form =
  | { kind: 'gateway'; gateway: GatewayItem | null }
  | { kind: 'line'; gateway: GatewayItem; port: number; line: SIPTrunkItem | null }
  | { kind: 'carrier'; carrier: SIPTrunkItem | null }

type Removal = { title: string; description: string; confirm: string; path: string; done: string }

const load = async <T,>(path: string, what: string): Promise<T> => {
  const response = await gatewayFetch(path)
  if (!response.ok) throw new Error(`Could not load ${what}.`)
  return response.json() as Promise<T>
}

export function OutsideLinesPage() {
  const queryClient = useQueryClient()
  const gateways = useQuery({ queryKey: ['gateways'], queryFn: () => load<GatewayItem[]>('/v1/gateways', 'your gateways') })
  const trunks = useQuery({ queryKey: ['sipTrunks'], queryFn: () => load<SIPTrunkItem[]>('/v1/sip-trunks', 'your connections') })
  const seesFlows = useSession().can('dialplans.manage')
  const flows = useQuery({ queryKey: ['callFlows'], enabled: seesFlows, queryFn: () => load<CallFlow[]>('/v1/call-flows', 'your call flows') })
  const lines = (trunks.data ?? []).filter(isLine)
  const carriers = (trunks.data ?? []).filter(trunk => !isLine(trunk))
  // Apart from the list: Asterisk can take seconds to answer, and the ports do not wait for it.
  const status = useQuery({ queryKey: ['lineStatus'], enabled: lines.length > 0, refetchInterval: 10_000, queryFn: () => load<Record<string, LineStatus>>('/v1/sip-trunks/status', 'the line status') })
  // An old answer is not shown as current. It ages without any change to the query, so the page looks again itself.
  const [, setLooked] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setLooked(count => count + 1), 5_000)
    return () => clearInterval(timer)
  }, [])
  const isPaused = status.fetchStatus === 'paused'
  const statuses = currentStatuses({ data: status.data, isError: status.isError, isPaused, dataUpdatedAt: status.dataUpdatedAt }, Date.now())
  const checking = status.isPending && !isPaused
  const [detailsFor, setDetailsFor] = useState<string | null>(null)
  const detailed = lines.find(line => line.id === detailsFor)

  const [form, setForm] = useState<Form | null>(null)
  const [nameDraft, setNameDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [removal, setRemoval] = useState<Removal | null>(null)
  const [passwordFor, setPasswordFor] = useState<SIPTrunkItem | null>(null)
  // A line added a moment ago has no password to replace.
  const [isNew, setIsNew] = useState(false)
  // Its port takes focus back when the password window closes.
  const returnTo = useRef<HTMLButtonElement | null>(null)
  const [account, setAccount] = useState<{ name: string; setup: string; account: SipAccount } | null>(null)

  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ['gateways'] }), queryClient.invalidateQueries({ queryKey: ['sipTrunks'] })])
  const open = (next: Form) => { setNameDraft(next.kind === 'line' ? next.line?.name ?? '' : ''); setError(''); setForm(next) }
  const saved = async (message: string) => { setForm(null); toast.success(message); await refresh() }

  // Every change that has no form of its own goes through here.
  const run = async (request: () => Promise<Response>, fallback: string, done: (response: Response) => void | Promise<void>) => {
    setBusy(true); setError('')
    try {
      const response = await request()
      if (!response.ok) throw new Error((await response.text()).trim() || fallback)
      await done(response)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : fallback)
    } finally {
      await refresh(); setBusy(false)
    }
  }
  const remove = (target: Removal) => run(() => gatewayFetch(target.path, { method: 'DELETE' }), 'Could not delete it.', () => { setRemoval(null); toast.success(target.done) })
  const retry = (line: SIPTrunkItem) => run(() => gatewayFetch(`/v1/sip-trunks/${line.id}/provision`, { method: 'POST' }), 'Could not provision the line.', () => { toast.success(`Asterisk updated for ${line.name}.`) })
  const createPassword = (line: SIPTrunkItem) => run(
    () => gatewayFetch(`/v1/sip-trunks/${line.id}/sip-account`, { method: 'POST', headers: { Accept: 'application/json' } }),
    'Could not create a password for this line. Try again.',
    async response => { returnTo.current = document.querySelector<HTMLButtonElement>(`[aria-label="${CSS.escape(`Actions for ${line.name}`)}"]`); setAccount({ name: line.name, setup: gatewaySetup(gateways.data?.find(gateway => gateway.id === line.gatewayId)?.model ?? 'other'), account: await response.json() as SipAccount }); setPasswordFor(null) },
  )
  const lineSaved = async ({ created, problem }: LineSaved) => {
    setForm(null); setError(problem ?? '')
    await refresh()
    if (!created) { if (!problem) toast.success('Line saved.'); return }
    if (created.provisioningState === 'error') setError(`Line ${created.name} was added, but Asterisk could not be updated. Retry it from its port.`)
    else if (created.provisioningState === 'pending') toast.info(`Line ${created.name} is saved but not in Asterisk: switch tenant contexts on in the gateway.`)
    // A new line is no use without its password, so offer it straight away.
    else { setIsNew(true); setPasswordFor(created) }
  }

  const loadError = gateways.error?.message || trunks.error?.message
  const loading = gateways.isPending || trunks.isPending
  const empty = !loading && !loadError && !gateways.data?.length && !carriers.length
  const addMenu = <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild><Button><Plus />Add connection<ChevronDown /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-auto min-w-64">
      <DropdownMenuItem onSelect={() => open({ kind: 'gateway', gateway: null })}><Router /><span>PSTN gateway<span className="block text-xs text-muted-foreground">Analog phone lines</span></span></DropdownMenuItem>
      <DropdownMenuItem onSelect={() => open({ kind: 'carrier', carrier: null })}><Globe /><span>SIP carrier<span className="block text-xs text-muted-foreground">Twilio or another provider</span></span></DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>

  const titles = !form ? null
    : form.kind === 'gateway' ? [form.gateway ? 'Edit PSTN gateway' : 'Add PSTN gateway', 'A device that connects analog phone lines, one per port.']
    : form.kind === 'line' ? [form.line ? 'Edit line' : `Add a line on port ${form.port}`, `One analog phone line on ${form.gateway.name}.`]
    : [form.carrier ? 'Edit SIP carrier' : 'Add SIP carrier', 'Use the details your carrier gave you.']

  return <section className="space-y-6 py-6">
    <PageHeader title="Outside lines" description="How calls get in from and out to the public phone network." action={empty ? undefined : addMenu} />
    {(loadError || (error && !removal && !passwordFor)) && <p role="alert" className="rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{loadError || error}</p>}
    {loading && <div role="status" aria-label="Loading" className="space-y-3"><Skeleton className="h-56 w-full rounded-3xl" /></div>}

    {empty && <Empty className="rounded-3xl border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon"><Cable /></EmptyMedia>
        <EmptyTitle>No outside lines yet</EmptyTitle>
        <EmptyDescription>Extensions can already call each other. Add a connection to reach the outside world.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>{addMenu}</EmptyContent>
    </Empty>}

    {!loading && gateways.data?.map(gateway => <GatewayPanel key={gateway.id} gateway={gateway} lines={lines.filter(line => line.gatewayId === gateway.id)} destination={line => lineDestination(line, flows.data ?? [])} statuses={statuses} checking={checking} busy={busy}
      onDetails={line => { returnTo.current = document.querySelector<HTMLButtonElement>(`[aria-label="${CSS.escape(`Actions for ${line.name}`)}"]`); setDetailsFor(line.id) }}
      onAdd={port => open({ kind: 'line', gateway, port, line: null })}
      onEdit={line => open({ kind: 'line', gateway, port: line.port ?? 1, line })}
      onPassword={line => { setError(''); setIsNew(false); setPasswordFor(line) }}
      onRetry={line => void retry(line)}
      onDelete={line => { setError(''); setRemoval({ title: `Delete line ${line.name}?`, description: 'It is removed from EchoPBX and from Asterisk, with its SIP password. The gateway port stops making and receiving calls.', confirm: 'Delete line', path: `/v1/sip-trunks/${line.id}`, done: `Line ${line.name} deleted.` }) }}
      onRename={() => open({ kind: 'gateway', gateway })}
      onRemove={() => { setError(''); setRemoval({ title: `Delete gateway ${gateway.name}?`, description: 'It has no lines, so no calls are affected.', confirm: 'Delete gateway', path: `/v1/gateways/${gateway.id}`, done: `Gateway ${gateway.name} deleted.` }) }} />)}

    {lines.length > 0 && <p className="max-w-2xl text-sm text-muted-foreground">To call outside, dial 0 and then the number: lines are tried in name order, and each extension has its own outside-calls switch. “Set up” means Asterisk has the line; “Registered” means the gateway port has connected to it.</p>}

    {carriers.length > 0 && <div className="space-y-3">
      <h2 className="text-base font-semibold">SIP carriers</h2>
      <ItemGroup className="gap-3">
        {carriers.map(carrier => <Item key={carrier.id} role="listitem" variant="outline" className="rounded-3xl bg-card p-4">
          <ItemMedia><span aria-hidden="true" className="grid size-11 place-items-center rounded-2xl bg-sky-100 text-sky-800"><Globe className="size-5" /></span></ItemMedia>
          <ItemContent className="min-w-0">
            <ItemTitle className="flex-wrap">{carrier.name}<Badge variant="outline" className={carrier.provisioningState === 'error' ? 'text-fault' : 'text-muted-foreground'}>{carrier.provisioningState === 'active' ? 'Ready' : carrier.provisioningState === 'error' ? 'Asterisk not updated' : 'Saved only'}</Badge></ItemTitle>
            <ItemDescription className="line-clamp-none [overflow-wrap:anywhere]"><span className="font-mono">{carrier.sipDomain}</span> · {carrier.authType === 'ip_acl' ? 'IP allowlist' : carrier.hasCredentials ? 'Username and password' : 'Password missing'}</ItemDescription>
          </ItemContent>
          <ItemActions><RowActions label={carrier.name} actions={[
            { label: 'Edit', disabled: busy, onSelect: () => open({ kind: 'carrier', carrier }) },
            { label: 'Delete', destructive: true, disabled: busy, onSelect: () => { setError(''); setRemoval({ title: `Delete carrier ${carrier.name}?`, description: 'Its settings and stored password are removed.', confirm: 'Delete carrier', path: `/v1/sip-trunks/${carrier.id}`, done: `${carrier.name} deleted.` }) } },
          ]} /></ItemActions>
        </Item>)}
      </ItemGroup>
      <p className="text-sm text-muted-foreground">Call out through a carrier with a “Call outside” block in a call flow. If one is not ready, edit and save it again.</p>
    </div>}

    <Sheet open={form !== null} onOpenChange={next => { if (!next && !busy) setForm(null) }}>
      <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="pr-16"><SheetTitle>{titles?.[0]}</SheetTitle><SheetDescription>{titles?.[1]}</SheetDescription></SheetHeader>
        <div className="px-6 pb-6">
          {form?.kind === 'gateway' && <GatewayForm gateway={form.gateway} onSaved={() => saved(form.gateway ? 'Gateway saved.' : 'Gateway added. Add a line on one of its ports.')} onCancel={() => setForm(null)} />}
          {form?.kind === 'line' && <FxoLineForm line={form.line} gateway={form.gateway} port={form.port} lines={lines} name={nameDraft} onNameChange={setNameDraft} busy={busy} onBusyChange={setBusy} onSaved={lineSaved} onCancel={() => setForm(null)} />}
          {form?.kind === 'carrier' && <CarrierForm carrier={form.carrier} onSaved={() => saved('Carrier saved.')} onCancel={() => setForm(null)} />}
        </div>
      </SheetContent>
    </Sheet>

    <LineDetails line={detailed} status={detailed && statuses?.[detailed.id]} checking={checking} returnFocus={returnTo} onClose={() => setDetailsFor(null)} />

    <ConfirmDialog open={removal !== null} onOpenChange={next => { if (!next) setRemoval(null) }} busy={busy} error={error} title={removal?.title ?? ''} description={removal?.description ?? ''} confirmLabel={removal?.confirm ?? ''} onConfirm={() => { if (removal) void remove(removal) }} />
    <ConfirmDialog open={passwordFor !== null} onOpenChange={next => { if (!next) { setPasswordFor(null); setError('') } }} busy={busy} error={error} title={isNew ? `Line ${passwordFor?.name ?? ''} added` : `New password for ${passwordFor?.name ?? ''}?`} description={isNew ? 'Create its password now and enter it on the gateway. It is shown only once.' : 'Any password it had stops working at once, and the gateway port stays offline until you enter the new one. It is shown only once.'} confirmLabel="Create password" onConfirm={() => { if (passwordFor) void createPassword(passwordFor) }} />
    <SipPasswordDialog account={account?.account ?? null} line={account?.name} setup={account?.setup} returnFocus={returnTo} onClose={() => setAccount(null)} />
  </section>
}
