import { CallHistory } from '@/components/calls/call-history'
import { Card, CardContent } from '@/components/ui/card'

export function HistoryPage({ canCall, onCall }: { canCall: boolean; onCall: (number: string) => void }) {
  return <section className="py-8">
    <p className="text-sm font-medium text-connected">Call desk</p>
    <h1 className="mt-2 text-3xl font-semibold tracking-tight">Call history</h1>
    <p className="mt-2 max-w-xl text-sm text-muted-foreground">Calls placed and received on your account. Save a number into your personal address book.</p>
    <Card className="mt-7 shadow-none"><CardContent className="pt-6"><CallHistory paged canCall={canCall} onCall={onCall} /></CardContent></Card>
  </section>
}
