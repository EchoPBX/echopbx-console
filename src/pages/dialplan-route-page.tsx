import { useEffect, useMemo, useState } from 'react'
import { Link, useBlocker, useNavigate, useParams } from 'react-router'
import type { NodeMouseHandler } from '@xyflow/react'
import { DialplanCanvas } from '@/components/dialplan/canvas'
import { editableStepKinds, newStep, routeFlow, stepLabel, type FlowNode } from '@/components/dialplan/model'
import { StepInspector } from '@/components/dialplan/step-inspector'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useMediaQuery } from '@/hooks/use-media-query'
import { hasUnsaved, setUnsaved } from '@/lib/unsaved'
import { useSession } from '@/lib/session'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { toast } from 'sonner'
import { gatewayFetch } from '@/services/gateway'
import type { DialplanGraph, DialplanRoute, DialplanStep, ExtensionItem } from '@/types'

export function DialplanRoutePage() {
  const params = useParams()
  const contextName = decodeURIComponent(params.context ?? '')
  const extension = decodeURIComponent(params.extension ?? '')
  const navigate = useNavigate()
  const { tenant } = useSession()
  const tenantNumber = tenant?.number ?? 1
  const wide = useMediaQuery('(min-width: 1024px)')
  const [asterisk, setAsterisk] = useState('')
  const [inspecting, setInspecting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [extensions, setExtensions] = useState<ExtensionItem[]>([])
  const [route, setRoute] = useState<DialplanRoute | null>(null)
  const [saved, setSaved] = useState('')
  const [name, setName] = useState('')
  const [steps, setSteps] = useState<DialplanStep[]>([])
  const [selected, setSelected] = useState(0)
  const [kindToAdd, setKindToAdd] = useState<DialplanStep['kind']>('hangup')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const [graphResponse, extensionResponse] = await Promise.all([
          gatewayFetch('/v1/dialplan'),
          gatewayFetch('/v1/extensions'),
        ])
        if (!graphResponse.ok) throw new Error((await graphResponse.text()).trim() || 'Could not load the dialplan.')
        const nextGraph = await graphResponse.json() as DialplanGraph
        const nextExtensions = extensionResponse.ok ? await extensionResponse.json() as ExtensionItem[] : []
        const found = nextGraph.contexts?.find((item) => item.name === contextName)?.routes?.find((item) => item.extension === extension) ?? null
        if (!active) return
        setAsterisk(nextGraph.asterisk)
        setExtensions(nextExtensions)
        setRoute(found)
        setName(found?.name ?? '')
        setSteps(found?.steps ?? [])
        setSaved(JSON.stringify({ name: found?.name ?? '', steps: found?.steps ?? [] }))
        setSelected(0)
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'Could not load the route.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [contextName, extension])

  const dirty = JSON.stringify({ name, steps }) !== saved
  // Any navigation away, from the sidebar, header or a link, asks first.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => hasUnsaved() && currentLocation.pathname !== nextLocation.pathname)
  useEffect(() => {
    setUnsaved(dirty)
    return () => setUnsaved(false)
  }, [dirty])
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const readOnly = route?.readOnly ?? false
  const flow = useMemo(() => routeFlow(steps, contextName, extension, selected, extensions, tenantNumber), [steps, contextName, extension, selected, extensions, tenantNumber])
  const chooseStep: NodeMouseHandler<FlowNode> = (_, node) => {
    if (node.type !== 'step') return
    setSelected(Number(node.id.replace('step-', '')))
    setInspecting(true)
  }

  const updateStep = (next: DialplanStep) => setSteps((current) => current.map((step, index) => index === selected ? next : step))
  const moveStep = (direction: -1 | 1) => {
    const target = selected + direction
    if (target < 0 || target >= steps.length) return
    setSteps((current) => {
      const copy = [...current]
      const [item] = copy.splice(selected, 1)
      if (!item) return current
      copy.splice(target, 0, item)
      return copy
    })
    setSelected(target)
  }

  const save = async () => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const response = await gatewayFetch(`/v1/dialplan/${encodeURIComponent(contextName)}/${encodeURIComponent(extension)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), steps }),
      })
      if (!response.ok) throw new Error((await response.text()).trim() || 'Could not save the route.')
      const savedRoute = await response.json() as DialplanRoute
      setRoute(savedRoute)
      setName(savedRoute.name)
      setSteps(savedRoute.steps ?? [])
      setSaved(JSON.stringify({ name: savedRoute.name, steps: savedRoute.steps ?? [] }))
      setNotice(savedRoute.published ? 'Published to Asterisk.' : 'Route saved, but Asterisk has not confirmed it, or a GXW4108 line could not be updated. Check the Asterisk connection and save again.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save the route.')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    setError('')
    try {
      const response = await gatewayFetch(`/v1/dialplan/${encodeURIComponent(contextName)}/${encodeURIComponent(extension)}`, { method: 'DELETE' })
      // 502: the route is gone, but the GXW4108 lines could not be updated.
      if (!response.ok && response.status !== 502) throw new Error((await response.text()).trim() || 'Could not delete the route.')
      setConfirmDelete(false)
      if (response.ok) toast.success(`Route ${extension} deleted.`)
      else toast.error((await response.text()).trim() || 'The route was removed but the lines could not be updated.', { duration: Infinity, closeButton: true })
      setUnsaved(false)
      navigate(`/dialplan/${encodeURIComponent(contextName)}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not delete the route.')
    } finally {
      setBusy(false)
    }
  }

  const publishes = asterisk === 'connected'
  const addStep = () => {
    setSteps((current) => [...current, newStep(kindToAdd, contextName, extensions, tenantNumber)])
    setSelected(steps.length)
    setInspecting(true)
  }
  const inspector = steps[selected] ? (
    <StepInspector
      step={steps[selected]}
      index={selected}
      total={steps.length}
      context={contextName}
      extensions={extensions}
      tenantNumber={tenantNumber}
      readOnly={readOnly}
      onChange={updateStep}
      onMove={moveStep}
      onRemove={() => {
        setSteps((current) => current.filter((_, index) => index !== selected))
        setSelected((current) => Math.max(0, Math.min(current, steps.length - 2)))
        setInspecting(false)
      }}
    />
  ) : <p className="text-sm text-muted-foreground">Select a step.</p>

  return (
    <section className="py-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground"><Link to={`/dialplan/${encodeURIComponent(contextName)}`} className="inline-flex items-center font-mono hover:underline pointer-coarse:min-h-11">{contextName}</Link></p>
          <h1 className="mt-1 font-mono text-2xl font-semibold tracking-tight">{extension}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input aria-label="Route name" className="w-56" placeholder="Route name" value={name} disabled={readOnly || loading || !route} onChange={(event) => setName(event.target.value)} />
          <Button type="button" disabled={readOnly || !dirty || busy} onClick={() => void save()}>{busy ? 'Saving…' : !dirty ? 'Saved' : publishes ? 'Save and publish' : 'Save route'}</Button>
          <Button type="button" variant="ghost" className="text-fault" disabled={readOnly || busy || !route || route.readOnly} onClick={() => { setError(''); setConfirmDelete(true) }}>Delete</Button>
        </div>
      </div>
      {error && <p role="alert" className="mt-4 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}
      {notice && <p className="mt-4 rounded-lg border border-connected/30 bg-accent p-3 text-sm">{notice}</p>}
      {route?.readOnly && <p className="mt-4 rounded-lg border border-signal-amber/40 bg-signal-amber/10 p-3 text-sm">{route.readOnlyReason || 'This route cannot be edited here.'}</p>}
      {loading ? <p className="mt-6 text-sm text-muted-foreground">Loading the route…</p> : !route ? <p className="mt-6 text-sm text-muted-foreground">This route is not in the dialplan. <Link className="text-connected hover:underline" to={`/dialplan/${encodeURIComponent(contextName)}`}>Back to {contextName}</Link></p> : (
        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex h-[60svh] min-h-[420px] flex-col lg:h-[680px] overflow-hidden rounded-xl border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
              <p className="text-xs text-muted-foreground">{wide ? 'Steps run from top to bottom.' : 'Tap a step to edit it.'}</p>
              <div className="flex gap-2">
                <Select value={kindToAdd} disabled={readOnly} onValueChange={(value) => setKindToAdd(value as DialplanStep['kind'])}>
                  <SelectTrigger aria-label="Step to add" size="sm"><SelectValue /></SelectTrigger>
                  <SelectContent position="popper">{editableStepKinds.map((kind) => <SelectItem key={kind} value={kind}>{stepLabel(kind)}</SelectItem>)}</SelectContent>
                </Select>
                <Button type="button" size="sm" variant="outline" disabled={readOnly || steps.length >= 40} onClick={addStep}>Add step</Button>
              </div>
            </div>
            <div className="min-h-0 flex-1">
              <DialplanCanvas key={`${extension}-${steps.length}`} nodes={flow.nodes} edges={flow.edges} onNodeClick={chooseStep} />
            </div>
          </div>
          {wide && <aside className="rounded-xl border border-border bg-card p-4">{inspector}</aside>}
          <Sheet open={!wide && inspecting && !!steps[selected]} onOpenChange={setInspecting}>
            <SheetContent side="bottom" className="max-h-[80svh] overflow-y-auto">
              <SheetHeader className="pr-16">
                <SheetTitle>Step {selected + 1} of {steps.length}</SheetTitle>
                <SheetDescription>Changes are kept when you close this. Save the route to apply them.</SheetDescription>
              </SheetHeader>
              <div className="px-6 pb-6">{inspector}</div>
            </SheetContent>
          </Sheet>
        </div>
      )}
      <ConfirmDialog open={confirmDelete} onOpenChange={open => { if (!open) setConfirmDelete(false) }} busy={busy} error={error} title={`Delete route ${extension}?`} description={`Calls to this number in ${contextName} will no longer follow these steps.`} confirmLabel="Delete route" onConfirm={() => void remove()} />
      <ConfirmDialog open={blocker.state === 'blocked'} onOpenChange={open => { if (!open) blocker.reset?.() }} title="Leave without saving?" description="Your changes to this route have not been saved and will be lost." confirmLabel="Leave without saving" onConfirm={() => blocker.proceed?.()} />
    </section>
  )
}
