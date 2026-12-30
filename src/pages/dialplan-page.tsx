import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import type { NodeMouseHandler } from '@xyflow/react'
import { ChevronRight } from 'lucide-react'
import { DialplanCanvas } from '@/components/dialplan/canvas'
import { contextFlow, newStep, type FlowNode } from '@/components/dialplan/model'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PageHeader } from '@/components/page-header'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useSession } from '@/lib/session'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { toast } from 'sonner'
import { gatewayFetch } from '@/services/gateway'
import type { DialplanGraph } from '@/types'

export function DialplanPage() {
  const { context: contextParam = '' } = useParams()
  const navigate = useNavigate()
  const [graph, setGraph] = useState<DialplanGraph | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [contextName, setContextName] = useState('')
  const [extension, setExtension] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const { tenant } = useSession()
  const wide = useMediaQuery('(min-width: 1024px)')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const response = await gatewayFetch('/v1/dialplan')
      if (!response.ok) throw new Error((await response.text()).trim() || 'Could not load the dialplan.')
      const next = await response.json() as DialplanGraph
      if (!Array.isArray(next.contexts)) throw new Error('The dialplan service needs the latest gateway.')
      setGraph(next)
      if (!contextParam && next.phoneContext) navigate(`/dialplan/${encodeURIComponent(next.phoneContext)}`, { replace: true })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load the dialplan.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [contextParam])

  const selected = graph?.contexts.find((item) => item.name === decodeURIComponent(contextParam))
  const selectedRoutes = selected?.routes ?? []
  const flow = useMemo(() => selected ? contextFlow(selected.name, selectedRoutes) : { nodes: [], edges: [] }, [selected, selectedRoutes])
  const openRoute: NodeMouseHandler<FlowNode> = (_, node) => {
    if (!selected || node.type !== 'route') return
    navigate(`/dialplan/${encodeURIComponent(selected.name)}/${encodeURIComponent(node.id)}`)
  }

  const createContext = async () => {
    setBusy(true)
    setError('')
    try {
      const response = await gatewayFetch('/v1/dialplan/contexts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: contextName.trim() }) })
      if (!response.ok) throw new Error((await response.text()).trim() || 'Could not create the context.')
      setContextName('')
      navigate(`/dialplan/${encodeURIComponent(contextName.trim())}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create the context.')
    } finally {
      setBusy(false)
    }
  }

  const createRoute = async () => {
    if (!selected) return
    setBusy(true)
    setError('')
    const number = extension.trim()
    try {
      const response = await gatewayFetch(`/v1/dialplan/${encodeURIComponent(selected.name)}/${encodeURIComponent(number)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: number, steps: [newStep('noop', selected.name, [], tenant?.number ?? 1)] }),
      })
      if (!response.ok) throw new Error((await response.text()).trim() || 'Could not create the route.')
      setExtension('')
      navigate(`/dialplan/${encodeURIComponent(selected.name)}/${encodeURIComponent(number)}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create the route.')
    } finally {
      setBusy(false)
    }
  }

  const removeContext = async () => {
    if (!selected || selected.phone || selectedRoutes.length) return
    setBusy(true)
    setError('')
    try {
      const response = await gatewayFetch(`/v1/dialplan/contexts/${encodeURIComponent(selected.name)}`, { method: 'DELETE' })
      if (!response.ok) throw new Error((await response.text()).trim() || 'Could not delete the context.')
      setConfirmDelete(false)
      toast.success(`Context ${selected.name} deleted.`)
      navigate('/dialplan')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not delete the context.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={wide ? 'flex h-[calc(100svh-7.5rem)] min-h-[640px] flex-col py-6' : 'py-6'}>
      <PageHeader title="Dialplan" description="Each context holds the extensions a call can reach. Open one to edit its steps." />
      {graph?.asterisk === 'unavailable' && <p role="alert" className="mt-4 rounded-lg border border-signal-amber/40 bg-signal-amber/10 p-3 text-sm">Asterisk could not be read. Routes already stored in EchoPBX are shown, and new routes stay unpublished until Asterisk is available.</p>}
      {graph?.asterisk === 'not_configured' && <p className="mt-4 rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">Asterisk is not connected. Routes are saved in EchoPBX and published when Realtime is configured.</p>}
      {error && <p role="alert" className="mt-4 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}
      {!wide ? <div className="mt-4 space-y-4">
        {loading && <p className="text-sm text-muted-foreground">Loading the dialplan…</p>}
        {graph && <Select value={selected?.name ?? ''} onValueChange={(value) => navigate(`/dialplan/${encodeURIComponent(value)}`)}>
          <SelectTrigger aria-label="Context" className="w-full font-mono"><SelectValue placeholder="Choose a context" /></SelectTrigger>
          <SelectContent position="popper">{graph.contexts.map((item) => <SelectItem key={item.name} value={item.name}>{item.name}{item.phone ? ' (phones)' : ''}</SelectItem>)}</SelectContent>
        </Select>}
        {selected && <div className="rounded-xl border border-border bg-card p-4">
          {selectedRoutes.length ? <ul aria-label="Routes" className="divide-y divide-border">
            {selectedRoutes.map((item) => <li key={item.extension}>
              <Link to={`/dialplan/${encodeURIComponent(selected.name)}/${encodeURIComponent(item.extension)}`} className="flex min-h-12 items-center gap-3 py-2">
                <span className="font-mono text-sm">{item.extension}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{item.name !== item.extension ? item.name : ''}</span>
                <span className="text-xs text-muted-foreground">{item.steps.length} step{item.steps.length === 1 ? '' : 's'}</span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            </li>)}
          </ul> : <p className="text-sm text-muted-foreground">No routes in this context yet. Add a number or a pattern such as _9X.</p>}
          <div className="mt-3 space-y-2 border-t border-border pt-3">
                  <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void createRoute() }}>
                    <Input aria-label="New extension" className="min-w-0 flex-1 font-mono" placeholder="100 or _9X." value={extension} onChange={(event) => setExtension(event.target.value)} />
                    <Button type="submit" size="sm" disabled={busy || !extension.trim()}>Add route</Button>
                  </form>
            {!selected.phone && selectedRoutes.length === 0 && <Button type="button" size="sm" variant="ghost" className="text-fault" disabled={busy} onClick={() => { setError(''); setConfirmDelete(true) }}>Delete context</Button>}
          </div>
        </div>}
        <div className="rounded-xl border border-border bg-card p-4">
          <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void createContext() }}>
            <Input aria-label="New context" placeholder="echopbx-inbound" value={contextName} onChange={(event) => setContextName(event.target.value)} />
            <Button type="submit" size="sm" className="shrink-0" disabled={busy || !contextName.trim()}>Add context</Button>
          </form>
        </div>
      </div> : <div className="mt-4 grid min-h-0 flex-1 gap-4 grid-cols-[250px_minmax(0,1fr)]">
        <aside className="flex min-h-0 flex-col rounded-xl border border-border bg-card">
          <div className="border-b border-border px-3 py-2 text-xs font-medium text-muted-foreground">Contexts</div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {loading && <p className="px-2 py-3 text-sm text-muted-foreground">Loading…</p>}
            {graph?.contexts.map((item) => (
              <Link key={item.name} to={`/dialplan/${encodeURIComponent(item.name)}`} className={`mb-1 block rounded-lg px-2.5 py-2 text-sm ${item.name === selected?.name ? 'bg-accent text-accent-foreground' : 'hover:bg-muted'}`}>
                <span className="block font-mono text-xs">{item.name}</span>
                <span className="text-[11px] text-muted-foreground">{item.phone ? 'Phone context · ' : ''}{(item.routes ?? []).length} route{(item.routes ?? []).length === 1 ? '' : 's'}</span>
              </Link>
            ))}
          </div>
          <form className="border-t border-border p-3" onSubmit={(event) => { event.preventDefault(); void createContext() }}>
            <Input aria-label="New context" placeholder="echopbx-inbound" value={contextName} onChange={(event) => setContextName(event.target.value)} />
            <Button type="submit" size="sm" className="mt-2 w-full" disabled={busy || !contextName.trim()}>Add context</Button>
          </form>
        </aside>
        <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card">
          {selected ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
                <div>
                  <h2 className="font-mono text-sm">{selected.name}</h2>
                  <p className="text-xs text-muted-foreground">{selected.phone ? 'Extensions register here. ' : ''}A line means a step sends the call to another extension in this context.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void createRoute() }}>
                    <Input aria-label="New extension" className="w-36 font-mono" placeholder="100 or _9X." value={extension} onChange={(event) => setExtension(event.target.value)} />
                    <Button type="submit" size="sm" disabled={busy || !extension.trim()}>Add route</Button>
                  </form>
                  {!selected.phone && selectedRoutes.length === 0 && <Button type="button" size="sm" variant="ghost" className="text-fault" disabled={busy} onClick={() => { setError(''); setConfirmDelete(true) }}>Delete context</Button>}
                </div>
              </div>
              <div className="h-full min-h-[28rem] flex-1">
                {selectedRoutes.length ? <DialplanCanvas nodes={flow.nodes} edges={flow.edges} onNodeClick={openRoute} /> : <p className="p-6 text-sm text-muted-foreground">No routes in this context yet. Add a number or a pattern such as _9X.</p>}
              </div>
            </>
          ) : (
            <p className="p-6 text-sm text-muted-foreground">{loading ? 'Loading the dialplan…' : 'Choose a context.'}</p>
          )}
        </div>
      </div>}
      <ConfirmDialog open={confirmDelete} onOpenChange={open => { if (!open) setConfirmDelete(false) }} busy={busy} error={error} title={`Delete context ${selected?.name ?? ''}?`} description="The context is removed from the dialplan. This cannot be undone." confirmLabel="Delete context" onConfirm={() => void removeContext()} />
    </section>
  )
}
