import { Link } from 'react-router'
import { Activity } from 'lucide-react'
import { CallHistory } from '@/components/calls/call-history'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { LoadState } from '@/types'

export function CallDeskPage({ loadState, canSeeCalls, canCall, onCall, phoneConnected }: {
  loadState: LoadState
  canSeeCalls: boolean
  canCall: boolean
  onCall: (number: string) => void
  phoneConnected: boolean
}) {
  return <>
    <section className="flex flex-col justify-between gap-5 py-8 sm:flex-row sm:items-end">
      <div>
        <p className="mb-2 text-sm font-medium text-connected">Operator workspace</p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Your call desk</h1>
        <p className="mt-2 max-w-xl text-sm text-muted-foreground">A clear line to your team and customers.</p>
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Activity className="size-4" aria-hidden="true" />
        <span>{loadState === 'online' ? 'System is up' : loadState === 'offline' ? 'System is unavailable' : 'Checking system status'}</span>
      </div>
    </section>

    <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-7">
        <section className="relative overflow-hidden rounded-2xl bg-control-room px-6 py-7 text-white sm:px-8 sm:py-9" aria-labelledby="connection-title">
          <div className="absolute -right-20 -top-28 size-80 rounded-full border border-white/[0.07] shadow-[0_0_0_32px_rgba(255,255,255,0.02),0_0_0_64px_rgba(255,255,255,0.015)]" aria-hidden="true" />
          <div className="relative flex flex-col justify-between gap-7 md:flex-row md:items-end">
            <div className="max-w-lg">
              <Badge className={`mb-4 border-0 ${loadState === 'online' ? 'bg-connected/20 text-emerald-200' : 'bg-signal-amber/20 text-amber-100'}`}>
                <span className={`mr-1.5 size-1.5 rounded-full ${loadState === 'online' ? 'bg-emerald-300' : 'bg-signal-amber'}`} />
                {loadState === 'offline' ? 'System unavailable' : 'System up'}
              </Badge>
              <h2 id="connection-title" className="text-2xl font-semibold tracking-tight sm:text-[28px]">
                {loadState === 'offline' ? 'EchoPBX is unavailable' : 'Ready when you are.'}
              </h2>
              <p className="mt-3 max-w-md text-sm leading-6 text-slate-300">
                {loadState === 'offline' ? 'Please try again in a moment.' : 'Open Voice to connect an assigned line, then place and receive calls from your desk.'}
              </p>
            </div>
            <div className="flex items-center gap-2 border-t border-white/15 pt-5 text-sm md:border-l md:border-t-0 md:pl-7 md:pt-0"><span className={`size-2 rounded-full ${loadState === 'online' ? 'bg-emerald-300' : 'bg-signal-amber'}`} />{loadState === 'online' ? 'Available' : 'Unavailable'}</div>
          </div>
        </section>

        <Card className="border-border/80 shadow-none">
          <CardHeader className="flex-row items-start justify-between space-y-0">
            <div>
              <CardTitle className="text-base">Recent calls</CardTitle>
              <CardDescription className="mt-1">Your latest calls on this account. Save a number to your address book.</CardDescription>
            </div>
            {canSeeCalls && <Link className="text-sm font-medium text-connected hover:underline" to="/history">All calls</Link>}
          </CardHeader>
          <CardContent>
            {canSeeCalls ? <CallHistory canCall={canCall} onCall={onCall} /> : <p className="border-t border-border pt-5 text-sm text-muted-foreground">Call history appears here for accounts that can use the phone.</p>}
          </CardContent>
        </Card>
      </div>

      <div className="hidden xl:block"><p className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">Open the phone from the top-right button. It stays available as you navigate.</p></div>
    </div>

    <footer className="mt-10 flex flex-wrap justify-between gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
      <span>EchoPBX development console</span>
      <span>{phoneConnected ? 'Browser phone connected' : 'Browser phone requires SIP-over-WSS and TURN configuration'}</span>
    </footer>
  </>
}
