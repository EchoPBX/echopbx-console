import { CallHistory } from '@/components/calls/call-history'
import { PageHeader } from '@/components/page-header'
import { Card, CardContent } from '@/components/ui/card'

export function HistoryPage({ canCall, callBlocked, onCall }: { canCall: boolean; callBlocked: string; onCall: (number: string) => void }) {
  return <section className="py-6">
    <PageHeader title="Call history" description="Calls placed and received on your account." />
    <Card className="mt-6 min-w-0 shadow-none"><CardContent className="min-w-0"><CallHistory paged canCall={canCall} callBlocked={callBlocked} onCall={onCall} /></CardContent></Card>
  </section>
}
