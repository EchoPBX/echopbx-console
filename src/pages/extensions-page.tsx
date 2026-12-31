import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { CheckCircle2, Clock, Hash, Monitor, PhoneOutgoing, Plus, Smartphone, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { DataList } from '@/components/data-list'
import { PageHeader } from '@/components/page-header'
import { RowActions } from '@/components/row-actions'
import { gatewayFetch } from '@/services/gateway'
import type { ExtensionItem } from '@/types'

const states = {
  active: { label: 'Ready', Icon: CheckCircle2, color: 'border-connected/30 text-connected' },
  error: { label: 'Error', Icon: TriangleAlert, color: 'border-fault/30 text-fault' },
  pending: { label: 'Pending', Icon: Clock, color: 'text-muted-foreground' },
}

const State = ({ extension }: { extension: ExtensionItem }) => {
  const { label, Icon, color } = states[extension.provisioningState ?? 'active']
  return <Badge variant="outline" className={color}><Icon aria-hidden="true" />{label}</Badge>
}

function Devices({ extension }: { extension: ExtensionItem }) {
  const devices = [
    ...(extension.softphoneEnabled ? [{ label: 'Web phone', Icon: Monitor, tint: 'bg-connected/15 text-connected' }] : []),
    ...(extension.externalSipEnabled ? [{ label: 'SIP phone', Icon: Smartphone, tint: 'bg-sky-100 text-sky-800' }] : []),
  ]
  if (!devices.length) return <span className="text-muted-foreground">No device</span>
  return <span className="inline-flex flex-wrap gap-1.5">{devices.map(({ label, Icon, tint }) => <span key={label} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${tint}`}><Icon aria-hidden="true" className="size-3.5" />{label}</span>)}</span>
}

const Outside = ({ extension }: { extension: ExtensionItem }) => extension.outsideCallsEnabled
  ? <span className="inline-flex items-center gap-1.5 text-sm"><PhoneOutgoing aria-hidden="true" className="size-4 text-signal-amber" />Outside calls</span>
  : <span className="text-sm text-muted-foreground">Internal only</span>

const ExtensionNumber = ({ value }: { value: string }) => <span className="inline-grid min-w-14 place-items-center rounded-xl bg-panel-slate px-2.5 py-1.5 font-mono text-sm font-semibold text-white">{value}</span>

export function ExtensionsPage() {
  const queryClient = useQueryClient()
  const [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [number, setNumber] = useState(''), [name, setName] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [pending, setPending] = useState<ExtensionItem | null>(null)
  const query = useQuery({ queryKey: ['extensions'], queryFn: async () => {
    const response = await gatewayFetch('/v1/extensions')
    if (!response.ok) throw new Error('Could not load extensions.')
    return response.json() as Promise<ExtensionItem[]>
  } })
  const extensions = query.data ?? []

  const run = async (request: () => Promise<Response>, fallback: string, done: (response: Response) => void | Promise<void>) => {
    setBusy(true); setError('')
    try {
      const response = await request()
      if (!response.ok) throw new Error((await response.text()).trim() || fallback)
      await done(response)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : fallback)
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['extensions'] }); setBusy(false)
    }
  }
  const create = (event: FormEvent) => {
    event.preventDefault()
    void run(() => gatewayFetch('/v1/extensions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ number, name }) }), 'Could not create the extension.', async response => {
      const created = await response.json() as ExtensionItem
      setNumber(''); setName(''); setFormOpen(false)
      if (created.provisioningState === 'active') toast.success(`Extension ${created.number} is ready.`)
      else if (created.provisioningState === 'error') setError(`Extension ${created.number} was created, but Asterisk could not be updated. Retry it from the list.`)
      else toast.info(`Extension ${created.number} is saved. Retry it from the list when Asterisk is available.`)
    })
  }
  const remove = (extension: ExtensionItem) => run(() => gatewayFetch(`/v1/extensions/${extension.id}`, { method: 'DELETE' }), 'Could not delete this extension.', () => { setPending(null); toast.success(`Extension ${extension.number} deleted.`) })
  const provision = (extension: ExtensionItem) => run(() => gatewayFetch(`/v1/extensions/${extension.id}/provision`, { method: 'POST' }), 'Could not provision the extension.', () => { toast.success(`Asterisk updated for ${extension.number}.`) })
  const add = <Button onClick={() => { setError(''); setFormOpen(true) }}><Plus />Add extension</Button>
  const empty = !query.isPending && !query.error && !extensions.length
  const actions = (extension: ExtensionItem) => <RowActions label={`extension ${extension.number}`} actions={[
    { label: 'Details', to: `/extensions/${extension.id}` },
    ...(extension.provisioningState !== 'active' ? [{ label: 'Retry provisioning', disabled: busy, onSelect: () => void provision(extension) }] : []),
    { label: 'Delete', destructive: true, disabled: busy, onSelect: () => { setError(''); setPending(extension) } },
  ]} />
  const nameLink = (extension: ExtensionItem) => <Link className="font-medium hover:underline" to={`/extensions/${extension.id}`}>{extension.name}</Link>

  return <section className="space-y-6 py-6">
    <PageHeader title="Extensions" description="The people and phones inside your system, and what each one may do." action={empty ? undefined : add} />
    {(query.error || (error && !formOpen && !pending)) && <p role="alert" className="rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{query.error?.message || error}</p>}
    {query.isPending && <div role="status" aria-label="Loading" className="space-y-3"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>}
    {empty && <Empty className="rounded-3xl border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon"><Hash /></EmptyMedia>
        <EmptyTitle>No extensions yet</EmptyTitle>
        <EmptyDescription>Add one, then assign it to a member so they can call.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>{add}</EmptyContent>
    </Empty>}
    {extensions.length > 0 && <Card className="shadow-none"><CardContent>
      <DataList label="Extensions" rows={extensions} rowKey={extension => extension.id}
        columns={[
          { header: 'Extension', cell: extension => <span className="flex items-center gap-3"><ExtensionNumber value={extension.number} />{nameLink(extension)}</span> },
          { header: 'Devices', cell: extension => <Devices extension={extension} /> },
          { header: 'May call', cell: extension => <Outside extension={extension} /> },
          { header: 'Status', cell: extension => <State extension={extension} /> },
        ]}
        title={extension => <><ExtensionNumber value={extension.number} /><span className="min-w-0 flex-1 self-center">{nameLink(extension)}</span></>}
        details={extension => <><Devices extension={extension} /><Outside extension={extension} /><State extension={extension} /></>}
        actions={actions} />
    </CardContent></Card>}
    <Sheet open={formOpen} onOpenChange={open => { if (!busy) setFormOpen(open) }}>
      <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="pr-16"><SheetTitle>Add extension</SheetTitle><SheetDescription>Choose a unique number and a clear display name.</SheetDescription></SheetHeader>
        <form className="px-6 pb-6" onSubmit={create}>
          <FieldGroup className="gap-4">
            {error && <p role="alert" className="rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}
            <Field><FieldLabel htmlFor="new-extension-number">Extension number</FieldLabel><Input id="new-extension-number" className="font-mono" value={number} onChange={event => setNumber(event.target.value.replace(/\D/g, '').slice(0, 12))} inputMode="numeric" placeholder="1001" required minLength={2} /></Field>
            <Field><FieldLabel htmlFor="new-extension-name">Display name</FieldLabel><Input id="new-extension-name" value={name} onChange={event => setName(event.target.value)} placeholder="Front desk" required maxLength={100} /><FieldDescription>SIP credentials are generated for you.</FieldDescription></Field>
            <Button type="submit" disabled={busy || number.length < 2 || !name.trim()}>{busy ? 'Creating…' : 'Create extension'}</Button>
          </FieldGroup>
        </form>
      </SheetContent>
    </Sheet>
    <ConfirmDialog open={pending !== null} onOpenChange={open => { if (!open) setPending(null) }} busy={busy} error={error} title={`Delete extension ${pending?.number ?? ''}?`} description="It is removed from EchoPBX and from Asterisk, including its number." confirmLabel="Delete extension" onConfirm={() => { if (pending) void remove(pending) }} />
  </section>
}
