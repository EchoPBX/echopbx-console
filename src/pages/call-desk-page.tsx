import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { PhoneCall } from 'lucide-react'
import { CallHistory } from '@/components/calls/call-history'
import { DisabledHint } from '@/components/disabled-hint'
import { PageHeader } from '@/components/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import type { ExtensionItem } from '@/types'

export type DeskPhone = {
  lineState: 'Not registered' | 'Ready' | 'In call'
  line: ExtensionItem | undefined
  registered: boolean
  busy: boolean
  error: string
  onRegister: () => void
  onOpen: () => void
}

export function CallDeskPage({ canSeeCalls, canCall, callBlocked, onCall, phone }: {
  canSeeCalls: boolean
  canCall: boolean
  callBlocked: string
  onCall: (number: string) => void
  phone: DeskPhone | null
}) {
  const [number, setNumber] = useState('')
  const dial = (event: FormEvent) => {
    event.preventDefault()
    if (canCall && number.trim()) onCall(number)
  }
  return <section className="space-y-6 py-6">
    <PageHeader title="Call desk" />

    {phone && <Card className="shadow-none">
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-medium">Your line</h2>
              <Badge variant="outline" className={phone.lineState === 'Ready' ? 'border-connected/40 text-connected' : phone.lineState === 'In call' ? 'border-missed/40 text-missed' : 'text-muted-foreground'}>{phone.lineState}</Badge>
            </div>
            <p className="mt-1 truncate text-sm text-muted-foreground">{phone.line ? `${phone.line.number} · ${phone.line.name}` : 'No extension is assigned to you yet. Ask an administrator.'}</p>
          </div>
          {phone.registered
            ? <Button type="button" variant="outline" onClick={phone.onOpen}>Open phone</Button>
            : phone.line && <Button type="button" disabled={phone.busy} onClick={phone.onRegister}>{phone.busy ? 'Registering…' : 'Register'}</Button>}
        </div>
        {phone.error && <p role="alert" className="text-sm text-fault">{phone.error}</p>}
        <form onSubmit={dial} className="flex max-w-md gap-2">
          <Input aria-label="Number to call" inputMode="tel" placeholder="Number or extension" className="font-mono" value={number} onChange={event => setNumber(event.target.value.replace(/[^\d+*#() -]/g, '').slice(0, 32))} />
          <DisabledHint reason={callBlocked}>
            <Button type="submit" disabled={!canCall || !number.trim()}><PhoneCall />Call</Button>
          </DisabledHint>
        </form>
      </CardContent>
    </Card>}

    <Card className="shadow-none">
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <CardTitle>Recent calls</CardTitle>
        {canSeeCalls && <Link className="inline-flex items-center text-sm font-medium text-connected hover:underline pointer-coarse:min-h-11" to="/history">All calls</Link>}
      </CardHeader>
      <CardContent>
        {canSeeCalls ? <CallHistory canCall={canCall} callBlocked={callBlocked} onCall={onCall} /> : <p className="text-sm text-muted-foreground">Call history appears here for accounts that can use the phone.</p>}
      </CardContent>
    </Card>
  </section>
}
