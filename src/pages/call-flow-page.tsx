import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useBlocker, useNavigate, useParams } from 'react-router'
import { ArrowLeft, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { BlockInspector } from '@/components/flows/block-inspector'
import { blockIcons } from '@/components/flows/block-node'
import { dragType, FlowCanvas } from '@/components/flows/flow-canvas'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { addable, blockLabels, blockProblem, newBlock, nextId, nextVariable, removeBlock, variables, withBlock, type BlockType, type CallFlow, type FlowGraph } from '@/lib/flows'
import type { QueueItem } from '@/lib/queues'
import { freeNumber, isLine, lineChanges, lineDestination } from '@/lib/lines'
import { useSession } from '@/lib/session'
import { hasUnsaved, setUnsaved } from '@/lib/unsaved'
import { gatewayFetch } from '@/services/gateway'
import type { ExtensionItem, SIPTrunkItem } from '@/types'

const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
const blank: FlowGraph = { nodes: [newBlock('start', 'start', 0, 0, timezone)], edges: [] }

export function CallFlowRoute() {
  const { flowID = 'new' } = useParams()
  const flows = useQuery({ queryKey: ['callFlows'], queryFn: async () => {
    const response = await gatewayFetch('/v1/call-flows')
    if (!response.ok) throw new Error('Could not load the call flow.')
    return response.json() as Promise<CallFlow[]>
  } })
  if (flowID === 'new') return <Editor key="new" flow={null} others={flows.data ?? []} />
  const flow = flows.data?.find(item => item.id === flowID)
  if (flow) return <Editor key={flow.id} flow={flow} others={flows.data ?? []} />
  return <section className="py-6">{flows.isPending ? <Skeleton role="status" aria-label="Loading" className="h-96 w-full rounded-3xl" />
    : <p role="alert" className="text-sm text-muted-foreground">{flows.error?.message ?? 'This call flow does not exist.'} <Link className="text-connected hover:underline" to="/call-flows">Back to call flows</Link></p>}</section>
}

function Editor({ flow, others }: { flow: CallFlow | null; others: CallFlow[] }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [name, setName] = useState(flow?.name ?? '')
  const [typed, setNumber] = useState<string | null>(flow?.number ?? null)
  // The lines ticked in this editor; until one is, those that already come here.
  const [picked, setPicked] = useState<string[] | null>(null)
  const [graph, setGraph] = useState<FlowGraph>(flow?.graph ?? blank)
  const [saved, setSaved] = useState(() => JSON.stringify([flow?.name ?? '', flow?.number ?? '', flow?.graph ?? blank]))
  const [selected, setSelected] = useState('start')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(false)
  const extensions = useQuery({ queryKey: ['extensions'], queryFn: async () => {
    const response = await gatewayFetch('/v1/extensions')
    if (!response.ok) throw new Error('Could not load extensions.')
    return response.json() as Promise<ExtensionItem[]>
  } })

  const trunks = useQuery({ queryKey: ['sipTrunks'], queryFn: async () => {
    const response = await gatewayFetch('/v1/sip-trunks')
    if (!response.ok) throw new Error('Could not load your outside lines.')
    return response.json() as Promise<SIPTrunkItem[]>
  } })

  const session = useSession()
  // Queue names for queue blocks. Only people who may list queues get them; otherwise, or while loading or after a failure, the saved queue is kept as it is.
  const canListQueues = session.can('queues.manage') || session.can('dialplans.manage')
  const queues = useQuery({ queryKey: ['queues'], enabled: canListQueues, queryFn: async () => {
    const response = await gatewayFetch('/v1/queues')
    if (!response.ok) throw new Error('Could not load the queues.')
    return response.json() as Promise<QueueItem[]>
  } })
  const queueNote = !canListQueues ? 'Your role cannot list queues, so the saved queue is kept.'
    : queues.isPending ? 'Loading queues…'
    : queues.error ? `${queues.error.message} The saved queue is kept.` : ''
  const pstn = (trunks.data ?? []).filter(isLine)
  // A new flow is offered a free number, so choosing one is not a chore.
  const number = typed ?? freeNumber([...others.map(item => item.number), ...(extensions.data ?? []).map(item => item.number)])
  const here = pstn.filter(line => !!flow && line.inboundNumber === flow.number).map(line => line.id)
  const chosen = picked ?? here
  const linesChanged = picked !== null && (picked.length !== here.length || picked.some(id => !here.includes(id)))
  const dirty = linesChanged || JSON.stringify([name, typed ?? '', graph]) !== saved
  const blocker = useBlocker(({ currentLocation, nextLocation }) => hasUnsaved() && currentLocation.pathname !== nextLocation.pathname)
  useEffect(() => { setUnsaved(dirty); return () => setUnsaved(false) }, [dirty])
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const block = graph.nodes.find(item => item.id === selected) ?? graph.nodes[0]
  const saves = variables(graph.nodes)
  const problem = graph.nodes.map(item => blockProblem(item, saves, queues.data)).find(Boolean)
  const blocked = !name.trim() ? 'Name the flow to save it.' : number.length < 2 ? 'Give it a number of at least 2 digits.' : problem ? `${problem} to save.` : ''
  const add = (type: BlockType, x?: number, y?: number) => {
    const id = nextId(graph.nodes)
    // Without a drop point the block lands to the right of the selected one.
    let at = { x: x ?? (block?.x ?? 0) + 300, y: y ?? block?.y ?? 0 }
    while (x === undefined && graph.nodes.some(item => Math.abs(item.x - at.x) < 200 && Math.abs(item.y - at.y) < 100)) at = { x: at.x, y: at.y + 150 }
    setGraph({ ...graph, nodes: [...graph.nodes, { ...newBlock(type, id, at.x, at.y, timezone), ...(type === 'ask' && { variable: nextVariable(graph.nodes) }) }] })
    setSelected(id)
  }

  const save = async () => {
    setBusy(true); setError('')
    try {
      const response = await gatewayFetch(flow ? `/v1/call-flows/${flow.id}` : '/v1/call-flows', {
        method: flow ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.trim(), number, graph }),
      })
      if (!response.ok) throw new Error((await response.text()).trim() || 'Could not save the flow.')
      const next = await response.json() as CallFlow
      setNumber(next.number)
      setSaved(JSON.stringify([name, next.number, graph]))
      const failed: string[] = []
      if (session.can('trunks.manage')) {
        for (const change of lineChanges(pstn, chosen, flow?.number ?? '', next.number)) {
          const updated = await gatewayFetch(`/v1/sip-trunks/${change.line.id}`, {
            method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: change.line.name, inboundNumber: change.number }),
          })
          if (!updated.ok) failed.push(`${change.line.name}: ${(await updated.text()).trim()}`)
        }
      }
      await queryClient.invalidateQueries({ queryKey: ['sipTrunks'] })
      setPicked(null)
      setUnsaved(false)
      if (next.problem || failed.length) setError([next.problem, ...failed].filter(Boolean).join(' '))
      else toast.success(next.live ? `Saved. Dial ${next.number} to try it.` : 'Saved, but not running: tenant contexts are off.')
      await queryClient.invalidateQueries({ queryKey: ['callFlows'] })
      if (!flow) navigate(`/call-flows/${next.id}`, { replace: true })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save the flow.')
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    if (!flow) return
    setBusy(true); setError('')
    try {
      const response = await gatewayFetch(`/v1/call-flows/${flow.id}`, { method: 'DELETE' })
      if (!response.ok) throw new Error((await response.text()).trim() || 'Could not delete the flow.')
      setUnsaved(false)
      toast.success(`${flow.name} deleted.`)
      await queryClient.invalidateQueries({ queryKey: ['callFlows'] })
      navigate('/call-flows')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not delete the flow.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="flex flex-col gap-4 py-6 lg:h-[calc(100svh-7.5rem)] lg:min-h-[640px]">
    <div className="flex flex-wrap items-center gap-2">
      <Button asChild variant="ghost" size="icon" aria-label="All call flows"><Link to="/call-flows"><ArrowLeft /></Link></Button>
      <h1 className="sr-only">{flow ? `Call flow ${flow.name}` : 'New call flow'}</h1>
      <Input aria-label="Flow name" className="w-56 font-semibold" placeholder="Name, such as Sales" maxLength={80} value={name} onChange={event => setName(event.target.value)} />
      <Input aria-label="Flow number" className="w-32 font-mono" placeholder="Number" inputMode="numeric" value={number} onChange={event => setNumber(event.target.value.replace(/\D/g, '').slice(0, 12))} />
      <p className="min-w-0 flex-1 text-sm text-muted-foreground">{blocked || (dirty ? 'Unsaved changes.' : '')}</p>
      {flow && <Button type="button" variant="ghost" className="text-fault" disabled={busy} onClick={() => { setError(''); setRemoving(true) }}><Trash2 />Delete</Button>}
      <Button type="button" disabled={busy || !dirty || !!blocked} onClick={() => void save()}>{busy ? 'Saving…' : dirty ? 'Save and publish' : 'Saved'}</Button>
    </div>
    {error && !removing && <p role="alert" className="rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}

    <div role="toolbar" aria-label="Add a block" className="flex flex-wrap items-center gap-2">
        {addable.map(type => {
          const { Icon, tint } = blockIcons[type]
          return <Button key={type} type="button" variant="outline" draggable className="h-auto cursor-grab gap-2 rounded-full bg-card py-1.5 pl-1.5"
            onDragStart={event => { event.dataTransfer.setData(dragType, type); event.dataTransfer.effectAllowed = 'move' }} onClick={() => add(type)}>
            <span aria-hidden="true" className={`grid size-7 place-items-center rounded-full ${tint}`}><Icon className="size-4" /></span>{blockLabels[type]}
          </Button>
        })}
      <p className="hidden text-sm text-muted-foreground xl:block">Drag onto the canvas, or click to add.</p>
    </div>

    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="h-[60svh] min-h-96 overflow-hidden rounded-3xl border border-border bg-control-room/5 lg:h-auto">
        <FlowCanvas graph={graph} selected={selected} queues={queues.data} onSelect={setSelected} onChange={setGraph} onDrop={add} />
      </div>
      <aside aria-label="Block settings" className="overflow-y-auto rounded-3xl border border-border bg-card p-4">
        {block && <BlockInspector key={block.id} block={block} extensions={extensions.data ?? []} variables={saves} edges={graph.edges} queues={queues.data} queueNote={queueNote} lines={(trunks.data ?? []).filter(trunk => !isLine(trunk))}
          incoming={session.can('trunks.manage') ? { lines: pstn, chosen, dialsOut: graph.nodes.some(item => item.type === 'call'), goes: line => lineDestination(line, others), onChange: setPicked } : undefined}
          onChange={next => setGraph(withBlock(graph, next))}
          onRemove={() => { const left = removeBlock(graph.nodes, graph.edges, block.id); setGraph({ nodes: left.blocks, edges: left.edges }); setSelected('start') }} />}
        {(extensions.error ?? trunks.error) && <p role="alert" className="mt-3 text-sm text-fault">{(extensions.error ?? trunks.error)?.message}</p>}
      </aside>
    </div>

    <ConfirmDialog open={removing} onOpenChange={open => { if (!open) setRemoving(false) }} busy={busy} error={error} title={`Delete ${flow?.name ?? 'this flow'}?`} description={`Calls to ${flow?.number ?? 'its number'} stop working. This cannot be undone.`} confirmLabel="Delete flow" onConfirm={() => void remove()} />
    <ConfirmDialog open={blocker.state === 'blocked'} onOpenChange={open => { if (!open) blocker.reset?.() }} title="Leave without saving?" description="Your changes to this flow will be lost." confirmLabel="Discard changes" onConfirm={() => { setUnsaved(false); blocker.proceed?.() }} />
  </section>
}
