import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ChevronRight, Plus, Workflow } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item'
import { Skeleton } from '@/components/ui/skeleton'
import { isLine } from '@/lib/lines'
import { useSession } from '@/lib/session'
import { gatewayFetch } from '@/services/gateway'
import type { CallFlow } from '@/lib/flows'
import type { SIPTrunkItem } from '@/types'

export function CallFlowsPage() {
  const seesLines = useSession().can('trunks.manage')
  const flows = useQuery({ queryKey: ['callFlows'], queryFn: async () => {
    const response = await gatewayFetch('/v1/call-flows')
    if (!response.ok) throw new Error('Could not load your call flows.')
    return response.json() as Promise<CallFlow[]>
  } })
  const lines = useQuery({ queryKey: ['sipTrunks'], enabled: seesLines, queryFn: async () => {
    const response = await gatewayFetch('/v1/sip-trunks')
    if (!response.ok) throw new Error('Could not load your outside lines.')
    return response.json() as Promise<SIPTrunkItem[]>
  } })
  const add = <Button asChild><Link to="/call-flows/new"><Plus />New call flow</Link></Button>
  const empty = flows.data?.length === 0

  return <section className="space-y-6 py-6">
    <PageHeader title="Call flows" description="What happens when someone calls: who rings, menus, opening hours and messages." action={empty ? undefined : add} />
    {flows.error && <p role="alert" className="rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{flows.error.message}</p>}
    {flows.isPending && <div role="status" aria-label="Loading"><Skeleton className="h-20 w-full rounded-3xl" /></div>}
    {flows.data?.some(flow => !flow.live) && <p role="alert" className="rounded-lg border border-signal-amber/40 bg-signal-amber/10 p-3 text-sm">Flows are saved but not running: switch tenant contexts on in the gateway.</p>}
    {empty && <Empty className="rounded-3xl border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon"><Workflow /></EmptyMedia>
        <EmptyTitle>No call flows yet</EmptyTitle>
        <EmptyDescription>Extensions already ring when dialled. Add a flow when a call should do more than that.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>{add}</EmptyContent>
    </Empty>}
    <ItemGroup className="gap-3">
      {flows.data?.map(flow => {
        const rung = (lines.data ?? []).filter(line => isLine(line) && line.inboundNumber === flow.number)
        return <Item key={flow.id} role="listitem" variant="outline" asChild className="rounded-3xl bg-card p-4">
          <Link to={`/call-flows/${flow.id}`}>
            <ItemMedia><span className="inline-grid h-11 min-w-16 place-items-center rounded-2xl bg-panel-slate px-3 font-mono text-sm font-semibold text-white">{flow.number}</span></ItemMedia>
            <ItemContent className="min-w-0">
              <ItemTitle>{flow.name}</ItemTitle>
              <ItemDescription>{flow.graph.nodes.length - 1} block{flow.graph.nodes.length === 2 ? '' : 's'}{rung.length > 0 && ` · answers ${rung.map(line => line.name).join(', ')}`}</ItemDescription>
            </ItemContent>
            <ItemActions><ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" /></ItemActions>
          </Link>
        </Item>
      })}
    </ItemGroup>
  </section>
}
