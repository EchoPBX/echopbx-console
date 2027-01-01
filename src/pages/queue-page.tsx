import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { DataList } from '@/components/data-list'
import { PageHeader } from '@/components/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { allowedChoice, allowedInSave, queueProblem, queueSettingsOf, saveNotice, strategies, type QueueCandidate, type QueueItem, type QueueMember, type QueueSettings } from '@/lib/queues'
import { gatewayFetch } from '@/services/gateway'

export function QueueRoute() {
  const { queueID = 'new' } = useParams()
  // Members' state changes while the page is open (calls, pauses from other screens), so it is re-read every 10 seconds.
  const queues = useQuery({ queryKey: ['queues'], refetchInterval: 10_000, queryFn: async () => {
    const response = await gatewayFetch('/v1/queues')
    if (!response.ok) throw new Error('Could not load the queue.')
    return response.json() as Promise<QueueItem[]>
  } })
  if (queueID === 'new') return <QueueEditor key="new" queue={null} />
  const queue = queues.data?.find(item => item.id === queueID)
  if (queue) return <QueueEditor key={queue.id} queue={queue} />
  return <section className="py-6">{queues.isPending ? <Skeleton role="status" aria-label="Loading" className="h-96 w-full rounded-3xl" />
    : <p role="alert" className="text-sm text-muted-foreground">{queues.error?.message ?? 'This queue does not exist.'} <Link className="text-connected hover:underline" to="/queues">Back to queues</Link></p>}</section>
}

// The form holds text, so an empty number field is caught by queueProblem rather than read as 0.
type Draft = {
  name: string
  number: string
  strategy: string
  ringSeconds: string
  retrySeconds: string
  wrapupSeconds: string
  maxCallers: string
  autopauseAfter: string
  music: string
  allowed: string[]
  allowedFrom: string[]
}

const numberOf = (value: string) => value.trim() === '' ? Number.NaN : Number(value)

function draftOf(queue: QueueItem | null): Draft {
  const allowed = allowedChoice(queue?.allowedExtensionIds ?? [])
  return {
    name: queue?.name ?? '',
    number: queue?.number ?? '',
    strategy: queue?.strategy ?? 'ringall',
    ringSeconds: String(queue?.ringSeconds ?? 20),
    retrySeconds: String(queue?.retrySeconds ?? 5),
    wrapupSeconds: String(queue?.wrapupSeconds ?? 10),
    maxCallers: String(queue?.maxCallers ?? 0),
    autopauseAfter: String(queue?.autopauseAfter ?? 0),
    music: queue?.music ?? 'default',
    allowed: allowed.chosen,
    allowedFrom: allowed.from,
  }
}

function settingsOf(draft: Draft): QueueSettings {
  return {
    name: draft.name,
    number: draft.number.trim(),
    strategy: draft.strategy,
    ringSeconds: numberOf(draft.ringSeconds),
    retrySeconds: numberOf(draft.retrySeconds),
    wrapupSeconds: numberOf(draft.wrapupSeconds),
    maxCallers: numberOf(draft.maxCallers),
    autopauseAfter: numberOf(draft.autopauseAfter),
    music: draft.music.trim(),
  }
}

async function failureText(response: Response, fallback: string) {
  const body = (await response.text()).trim()
  if (!body || body.startsWith('<!')) return fallback
  return body
}

function memberStatus(member: QueueMember) {
  if (!member.joined) return 'Not joined'
  if (member.paused) return 'Joined, paused'
  return member.reachable ? 'Ready for calls' : 'Joined, phone not reachable'
}

function QueueEditor({ queue }: { queue: QueueItem | null }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<Draft>(() => draftOf(queue))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(false)
  const [memberBusy, setMemberBusy] = useState('')
  const [memberError, setMemberError] = useState('')
  const candidates = useQuery({ queryKey: ['queueCandidates'], queryFn: async () => {
    const response = await gatewayFetch('/v1/queues/candidates')
    if (!response.ok) throw new Error('Could not load the extensions you can allow.')
    return response.json() as Promise<QueueCandidate[]>
  } })
  const choices = candidates.data ?? []
  // Allowed extensions the gateway will no longer accept (disabled) are dropped on save.
  const dropped = candidates.data ? draft.allowed.filter(id => !choices.some(candidate => candidate.extensionId === id)).length : 0
  const set = (field: keyof Omit<Draft, 'allowed' | 'allowedFrom'>) => (value: string) => setDraft(current => ({ ...current, [field]: value }))

  const save = async (event: FormEvent) => {
    event.preventDefault()
    const settings = settingsOf(draft)
    const problem = queueProblem(settings)
    if (problem) { setError(problem); return }
    // Sent only when the choice changed and the candidates are known; otherwise the gateway keeps the stored list.
    const allowed = allowedInSave(draft.allowedFrom, draft.allowed, candidates.data)
    setBusy(true); setError('')
    try {
      const response = await gatewayFetch(queue ? `/v1/queues/${queue.id}` : '/v1/queues', {
        method: queue ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...queueSettingsOf(settings), name: settings.name.trim(), ...(allowed === undefined ? {} : { allowedExtensionIds: allowed }) }),
      })
      if (!response.ok) throw new Error(await failureText(response, 'Could not save the queue.'))
      const saved = await response.json() as QueueItem
      await queryClient.invalidateQueries({ queryKey: ['queues'] })
      // A warning stays on screen until dismissed, so it survives the move to the new queue's page.
      const notice = saveNotice(saved)
      if (notice.tone === 'success') toast.success(notice.text)
      else toast.warning(notice.text, { duration: Number.POSITIVE_INFINITY })
      if (queue) {
        const stored = allowedChoice(saved.allowedExtensionIds)
        setDraft(current => ({ ...current, allowed: stored.chosen, allowedFrom: stored.from }))
      }
      if (!queue) navigate(`/queues/${saved.id}`, { replace: true })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save the queue.')
    } finally {
      setBusy(false)
    }
  }

  const removeQueue = async () => {
    if (!queue) return
    setBusy(true); setError('')
    try {
      const response = await gatewayFetch(`/v1/queues/${queue.id}`, { method: 'DELETE' })
      if (!response.ok) throw new Error(await failureText(response, 'Could not delete this queue.'))
      setRemoving(false)
      toast.success(`Queue ${queue.number} deleted.`)
      await queryClient.invalidateQueries({ queryKey: ['queues'] })
      navigate('/queues')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not delete this queue.')
    } finally {
      setBusy(false)
    }
  }

  // Joining and pausing send both flags, as the gateway requires.
  const setMember = async (member: QueueMember, joined: boolean, paused: boolean) => {
    if (!queue) return
    setMemberBusy(member.extensionId); setMemberError('')
    try {
      const response = await gatewayFetch(`/v1/queues/${queue.id}/members/${member.extensionId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ joined, paused }),
      })
      if (!response.ok) throw new Error(await failureText(response, 'Could not change this member.'))
      await queryClient.invalidateQueries({ queryKey: ['queues'] })
    } catch (reason) {
      setMemberError(reason instanceof Error ? reason.message : 'Could not change this member.')
    } finally {
      setMemberBusy('')
    }
  }

  return <section className="py-6">
    <PageHeader title={queue ? queue.name : 'New queue'} description={queue ? `Queue ${queue.number}` : 'Choose the settings, then who may join.'} action={queue && <Button variant="outline" className="text-fault" disabled={busy} onClick={() => { setError(''); setRemoving(true) }}>Delete queue</Button>} />
    <Button asChild variant="link" className="mt-2 px-0"><Link to="/queues"><ArrowLeft />All queues</Link></Button>
    {queue && !queue.live && <p role="alert" className="mt-4 rounded-lg border border-signal-amber/40 bg-signal-amber/10 p-3 text-sm">{queue.problem || 'Saved but not running: switch tenant contexts on in the gateway.'}</p>}

    <form onSubmit={event => void save(event)} className="mt-7 space-y-5">
      {error && <p role="alert" className="rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="shadow-none">
          <CardHeader><CardTitle className="text-base">Settings</CardTitle><CardDescription>How callers wait and how the queue rings people.</CardDescription></CardHeader>
          <CardContent>
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="queue-name">Name</FieldLabel>
                <Input id="queue-name" value={draft.name} onChange={event => set('name')(event.target.value)} maxLength={80} required />
              </Field>
              <Field>
                <FieldLabel htmlFor="queue-number">Number</FieldLabel>
                <Input id="queue-number" className="font-mono" inputMode="numeric" value={draft.number} onChange={event => set('number')(event.target.value)} maxLength={12} required aria-describedby="queue-number-hint" />
                <FieldDescription id="queue-number-hint">Dialling it enters the queue. 2 to 12 digits, not used by an extension, call flow or route.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="queue-strategy">Ring strategy</FieldLabel>
                <Select value={draft.strategy} onValueChange={set('strategy')}>
                  <SelectTrigger id="queue-strategy" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{strategies.map(strategy => <SelectItem key={strategy.value} value={strategy.value}>{strategy.label}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <NumberField id="queue-ring" label="Ring time (seconds)" value={draft.ringSeconds} onChange={set('ringSeconds')} min={5} max={120} />
                <NumberField id="queue-retry" label="Pause between tries (seconds)" value={draft.retrySeconds} onChange={set('retrySeconds')} min={0} max={60} />
                <NumberField id="queue-wrapup" label="Wrap-up time (seconds)" value={draft.wrapupSeconds} onChange={set('wrapupSeconds')} min={0} max={600} />
                <NumberField id="queue-max" label="Maximum callers" hint="0 means no limit" value={draft.maxCallers} onChange={set('maxCallers')} min={0} max={1000} />
                <NumberField id="queue-autopause" label="Auto-pause after missed calls" hint="0 means never" value={draft.autopauseAfter} onChange={set('autopauseAfter')} min={0} max={20} />
                <Field>
                  <FieldLabel htmlFor="queue-music">Music</FieldLabel>
                  <Input id="queue-music" value={draft.music} onChange={event => set('music')(event.target.value)} maxLength={40} />
                </Field>
              </div>
            </FieldGroup>
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader><CardTitle className="text-base">Allowed extensions</CardTitle><CardDescription>Only these extensions can join the queue. Their users can join and pause from the call desk.</CardDescription></CardHeader>
          <CardContent>
            <FieldSet className="gap-0">
              <FieldLegend variant="label" className="sr-only">Allowed extensions</FieldLegend>
              {candidates.error && <p role="alert" className="mb-3 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{candidates.error.message}</p>}
              {candidates.isPending && <Skeleton role="status" aria-label="Loading" className="h-24 w-full" />}
              {candidates.data?.length === 0 && <FieldDescription>There are no enabled extensions to allow yet.</FieldDescription>}
              {dropped > 0 && <p role="status" className="mb-3 rounded-lg border border-signal-amber/40 bg-signal-amber/10 p-3 text-sm">{dropped === 1 ? 'One allowed extension is disabled' : `${dropped} allowed extensions are disabled`} and will be removed when you save.</p>}
              <FieldGroup data-slot="checkbox-group" className="gap-3">
                {choices.map(candidate => {
                  const id = `queue-allow-${candidate.extensionId}`
                  return <Field key={candidate.extensionId} orientation="horizontal">
                    <Checkbox id={id} checked={draft.allowed.includes(candidate.extensionId)} disabled={busy}
                      onCheckedChange={checked => setDraft(current => ({ ...current, allowed: checked === true ? [...current.allowed, candidate.extensionId] : current.allowed.filter(value => value !== candidate.extensionId) }))} />
                    <FieldLabel htmlFor={id} className="min-w-0 font-normal [overflow-wrap:anywhere]"><span className="font-mono">{candidate.extension}</span>{candidate.name}</FieldLabel>
                  </Field>
                })}
              </FieldGroup>
            </FieldSet>
          </CardContent>
        </Card>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save queue'}</Button>
      </div>
    </form>

    {queue && <Card className="mt-5 shadow-none">
      <CardHeader><CardTitle className="text-base">Members</CardTitle><CardDescription>Who is in the queue right now. Pausing keeps them in it but stops calls reaching them.</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        {memberError && <p role="alert" className="rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{memberError}</p>}
        {queue.members.length === 0
          ? <p className="text-sm text-muted-foreground">No extensions are allowed on this queue yet. Allow some above and save.</p>
          : <DataList
            label="Queue members"
            rows={queue.members}
            rowKey={member => member.extensionId}
            title={member => <>{member.name || 'Extension'} <span className="font-mono text-xs">{member.extension}</span></>}
            details={member => <span>{memberStatus(member)}</span>}
            columns={[
              { header: 'Extension', cell: member => <span className="font-mono">{member.extension}</span> },
              { header: 'Name', cell: member => member.name || '—' },
              { header: 'Status', cell: member => <Badge variant="outline" className={member.joined && !member.paused && member.reachable ? 'border-connected/30 text-connected' : 'text-muted-foreground'}>{memberStatus(member)}</Badge> },
            ]}
            actions={member => <div className="flex flex-wrap justify-end gap-2">
              <Button size="sm" variant="outline" disabled={memberBusy !== ''} aria-label={`${member.joined ? 'Leave' : 'Join'} the queue as ${member.extension}`}
                onClick={() => void setMember(member, !member.joined, member.paused)}>{member.joined ? 'Leave' : 'Join'}</Button>
              <Button size="sm" variant="outline" disabled={memberBusy !== '' || !member.joined} aria-label={`${member.paused ? 'Resume' : 'Pause'} ${member.extension} in the queue`}
                onClick={() => void setMember(member, member.joined, !member.paused)}>{member.paused ? 'Resume' : 'Pause'}</Button>
            </div>}
          />}
      </CardContent>
    </Card>}

    {queue && <ConfirmDialog open={removing} onOpenChange={open => { if (!open) setRemoving(false) }} busy={busy} error={error} title={`Delete queue ${queue.number}?`} description="Its settings and members are removed. A call flow that sends calls to this queue must be changed first." confirmLabel="Delete queue" onConfirm={() => void removeQueue()} />}
  </section>
}

function NumberField({ id, label, hint, value, onChange, min, max }: { id: string; label: string; hint?: string; value: string; onChange: (value: string) => void; min: number; max: number }) {
  return <Field>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <Input id={id} type="number" inputMode="numeric" min={min} max={max} step={1} value={value} onChange={event => onChange(event.target.value)} required aria-describedby={hint ? `${id}-hint` : undefined} />
    {hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
  </Field>
}
