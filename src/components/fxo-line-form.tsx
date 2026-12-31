import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import type { CallFlow } from '@/lib/flows'
import { freePorts, ringableRoutes } from '@/lib/lines'
import { useSession } from '@/lib/session'
import { gatewayFetch } from '@/services/gateway'
import type { DialplanGraph, GatewayItem, SIPTrunkItem } from '@/types'

/** What happened to a saved line. `created` is set for a new one. */
export type LineSaved = { created?: SIPTrunkItem; problem?: string }

/**
 * Adds or edits a PSTN gateway line: its name and the number its incoming calls ring.
 * The gateway generates the SIP user and password, so there is nothing else to enter.
 */
export function FxoLineForm({ line, gateway, port: initialPort, lines, name, onNameChange, busy, onBusyChange, onSaved, onCancel }: {
  line: SIPTrunkItem | null
  gateway: GatewayItem
  port: number
  lines: SIPTrunkItem[]
  name: string
  onNameChange: (name: string) => void
  busy: boolean
  onBusyChange: (busy: boolean) => void
  onSaved: (result: LineSaved) => void | Promise<void>
  onCancel: () => void
}) {
  // Listing the numbers needs its own permission; without it the number is typed.
  const canListRoutes = useSession().can('dialplans.manage')
  const [number, setNumber] = useState(line?.inboundNumber ?? '')
  const [error, setError] = useState('')
  const [port, setPort] = useState(initialPort)
  const dialplan = useQuery({
    queryKey: ['dialplan', 'line-numbers'],
    enabled: canListRoutes,
    staleTime: 0,
    queryFn: async () => {
      const response = await gatewayFetch('/v1/dialplan')
      if (!response.ok) throw new Error((await response.text()).trim() || 'Could not load the numbers.')
      return response.json() as Promise<DialplanGraph>
    },
  })
  // A line may also ring a call flow, which has its own number.
  const flows = useQuery({
    queryKey: ['callFlows'],
    enabled: canListRoutes,
    queryFn: async () => {
      const response = await gatewayFetch('/v1/call-flows')
      if (!response.ok) throw new Error('Could not load the call flows.')
      return response.json() as Promise<CallFlow[]>
    },
  })
  const routes = [
    // Outside callers cannot reach a flow that dials out.
    ...(flows.data ?? []).filter(flow => !flow.graph.nodes.some(block => block.type === 'call')).map(flow => ({ extension: flow.number, name: `Call flow: ${flow.name}` })),
    ...(dialplan.data ? ringableRoutes(dialplan.data) : []),
  ]
  const picker = canListRoutes && !dialplan.error
  // A stored number whose route was removed or now jumps elsewhere is not an option.
  const listed = routes.some(route => route.extension === number)
  const stale = picker && dialplan.isSuccess && !!line?.inboundNumber && !routes.some(route => route.extension === line.inboundNumber)
  // A line may wait for its destination, to be chosen here or in a call flow.
  const ready = name.trim() !== '' && (!picker || number === '' || listed)

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onBusyChange(true); setError('')
    try {
      const response = await gatewayFetch(line ? `/v1/sip-trunks/${line.id}` : '/v1/sip-trunks', {
        method: line ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(line ? { name, inboundNumber: number, port } : { name, provider: 'pstn', inboundNumber: number, gatewayId: gateway.id, port }),
      })
      if (!response.ok) {
        const message = (await response.text()).trim() || 'Could not save the line.'
        // 502: the change is stored, so the list is the place to retry it.
        if (line && response.status === 502) { await onSaved({ problem: message }); return }
        throw new Error(message)
      }
      await onSaved(line ? {} : { created: await response.json() as SIPTrunkItem })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save the line.')
    } finally {
      onBusyChange(false)
    }
  }

  return <form onSubmit={event => void save(event)}>
    <FieldGroup className="gap-4">
      {error && <p role="alert" className="rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}
      <Field>
        <FieldLabel htmlFor="line-name">Line name</FieldLabel>
        <Input id="line-name" value={name} onChange={event => onNameChange(event.target.value)} placeholder="Main line" required maxLength={100} autoComplete="off" />
      </Field>
      <Field>
        <FieldLabel htmlFor="line-port">Port on the device</FieldLabel>
        <Select value={String(port)} onValueChange={value => setPort(Number(value))}>
          <SelectTrigger id="line-port" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>{freePorts(lines, gateway.id, gateway.ports, line?.port).map(free => <SelectItem key={free} value={String(free)}>Port {free}</SelectItem>)}</SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel htmlFor="line-number">Incoming calls go to</FieldLabel>
        {!picker ? <>
          <Input id="line-number" className="font-mono" value={number} onChange={event => setNumber(event.target.value.replace(/\D/g, '').slice(0, 20))} inputMode="numeric" placeholder="2001" aria-describedby="line-number-hint" autoComplete="off" />
          <FieldDescription id="line-number-hint">{canListRoutes ? 'The numbers could not be loaded' : 'Your role cannot list the numbers'}, so type an extension or call flow number. This is checked when you save.</FieldDescription>
          {canListRoutes && <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => void dialplan.refetch()}>Load the numbers again</Button>}
        </> : dialplan.isPending ? <div role="status" aria-label="Loading numbers"><Skeleton className="h-9 w-full" /></div> : <>
          <Select value={number === '' ? 'none' : listed ? number : ''} onValueChange={value => setNumber(value === 'none' ? '' : value)}>
            <SelectTrigger id="line-number" className="w-full" aria-describedby="line-number-hint"><SelectValue placeholder="Choose where calls go" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Nothing yet</SelectItem>
              {routes.map(route => <SelectItem key={route.extension} value={route.extension}>
                <span className="font-mono">{route.extension}</span>{route.name !== route.extension && <span className="text-muted-foreground">{route.name}</span>}
              </SelectItem>)}
            </SelectContent>
          </Select>
          <FieldDescription id="line-number-hint">{stale ? `${line?.inboundNumber} can no longer be rung. Choose another.` : <>A call flow or an extension. You can also choose this line inside a <Link className="text-foreground underline underline-offset-4" to="/call-flows">call flow</Link>.</>}</FieldDescription>
        </>}
      </Field>
      <div className="flex gap-2">
        <Button type="submit" className="flex-1" disabled={busy || !ready}>{busy ? 'Saving…' : line ? 'Save line' : 'Add line'}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">{line ? 'The SIP user and password stay the same.' : 'A SIP user is generated for the line. After adding it, create its password and enter both on the gateway.'}</p>
    </FieldGroup>
  </form>
}
