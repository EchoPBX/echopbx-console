import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ChevronRight, Plus, Users } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item'
import { Skeleton } from '@/components/ui/skeleton'
import { strategies, type QueueItem } from '@/lib/queues'
import { gatewayFetch } from '@/services/gateway'

export function QueuesPage() {
  const queues = useQuery({ queryKey: ['queues'], queryFn: async () => {
    const response = await gatewayFetch('/v1/queues')
    if (!response.ok) throw new Error('Could not load your queues.')
    return response.json() as Promise<QueueItem[]>
  } })
  const add = <Button asChild><Link to="/queues/new"><Plus />New queue</Link></Button>
  const empty = queues.data?.length === 0

  return <section className="space-y-6 py-6">
    <PageHeader title="Queues" description="Callers wait here, with music, until someone who has joined the queue takes the call." action={empty ? undefined : add} />
    {queues.error && <p role="alert" className="rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{queues.error.message}</p>}
    {queues.isPending && <div role="status" aria-label="Loading"><Skeleton className="h-20 w-full rounded-3xl" /></div>}
    {queues.data?.some(queue => !queue.live) && <p role="alert" className="rounded-lg border border-signal-amber/40 bg-signal-amber/10 p-3 text-sm">Queues are saved but not running: switch tenant contexts on in the gateway.</p>}
    {empty && <Empty className="rounded-3xl border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon"><Users /></EmptyMedia>
        <EmptyTitle>No queues yet</EmptyTitle>
        <EmptyDescription>Put callers on hold until one of the people you choose is free. Add a queue, then a call flow that sends calls to it.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>{add}</EmptyContent>
    </Empty>}
    <ItemGroup className="gap-3">
      {queues.data?.map(queue => {
        const joined = queue.members.filter(member => member.joined).length
        const strategy = strategies.find(item => item.value === queue.strategy)?.label ?? queue.strategy
        return <Item key={queue.id} role="listitem" variant="outline" asChild className="rounded-3xl bg-card p-4">
          <Link to={`/queues/${queue.id}`}>
            <ItemMedia><span className="inline-grid h-11 min-w-16 place-items-center rounded-2xl bg-panel-slate px-3 font-mono text-sm font-semibold text-white">{queue.number}</span></ItemMedia>
            <ItemContent className="min-w-0">
              <ItemTitle>{queue.name}</ItemTitle>
              <ItemDescription>{strategy} · {joined} of {queue.members.length} joined{!queue.live && ' · not running'}</ItemDescription>
            </ItemContent>
            <ItemActions><ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" /></ItemActions>
          </Link>
        </Item>
      })}
    </ItemGroup>
  </section>
}
