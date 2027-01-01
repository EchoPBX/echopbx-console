import type { RefObject } from 'react'
import { registrations } from '@/components/outside-lines/gateway-panel'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { failureReason, registrationLabel, setupLabel } from '@/lib/lines'
import type { LineStatus, SIPTrunkItem } from '@/types'

const time = (value: string) => new Date(value).toLocaleString()

const explanations: Record<LineStatus['registration'], string> = {
  registered: 'The gateway port has connected to Asterisk.',
  unregistered: 'The gateway port has not connected to Asterisk. Check its server, username and password.',
  unknown: 'EchoPBX cannot tell whether the gateway port has connected.',
}

/** What Asterisk knows about one line's registration, and the attempts it refused. */
export function LineDetails({ line, status, checking, returnFocus, onClose }: {
  line: SIPTrunkItem | undefined
  status: LineStatus | undefined
  checking: boolean
  returnFocus: RefObject<HTMLButtonElement | null>
  onClose: () => void
}) {
  const { Icon, color } = registrations[status?.registration ?? 'unknown']
  const facts = [
    ['Setup', line && setupLabel[line.provisioningState]],
    ['SIP user', line?.authUsername],
    ['Source address', status?.address],
    ['Device', status?.device],
    ['Registration expires', status?.expiresAt && time(status.expiresAt)],
    ['Response time', status?.roundTripMillis === undefined ? undefined : `${status.roundTripMillis} ms`],
  ]
  return <Sheet open={line !== undefined} onOpenChange={open => { if (!open) onClose() }}>
    {/* A menu item opened it, so focus is sent back to the port by hand. */}
    <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md" onCloseAutoFocus={event => { if (returnFocus.current) { event.preventDefault(); returnFocus.current.focus() } }}>
      <SheetHeader className="pr-16"><SheetTitle>{line?.name}</SheetTitle><SheetDescription>Registration of port {line?.port}.</SheetDescription></SheetHeader>
      <div className="space-y-6 px-6 pb-6 text-sm">
        <div className="space-y-1">
          <p className={`flex items-center gap-1.5 font-semibold ${color}`}><Icon aria-hidden="true" className="size-4" />{checking ? 'Checking…' : registrationLabel(status)}</p>
          {!checking && <p className="text-muted-foreground">{explanations[status?.registration ?? 'unknown']}</p>}
        </div>
        <dl className="grid gap-3">
          {facts.map(([label, value]) => value && <div key={label} className="grid grid-cols-[9rem_minmax(0,1fr)] gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="[overflow-wrap:anywhere]">{value}</dd>
          </div>)}
        </dl>
        <div className="space-y-2">
          <h3 className="font-semibold">Failed attempts</h3>
          {!status?.failures.length
            ? <p className="text-muted-foreground">{status ? 'None recorded since the gateway last started.' : 'Not available.'}</p>
            : <ul className="divide-y divide-border/70">
              {status.failures.map((failure, index) => <li key={index} className="py-2">
                <span className="block font-medium">{failureReason(failure.reason)}</span>
                <span className="block text-muted-foreground [overflow-wrap:anywhere]">{time(failure.at)}{failure.address && ` from ${failure.address}`}</span>
              </li>)}
            </ul>}
          <p className="text-xs leading-5 text-muted-foreground">Attempts with a wrong username are not listed, because they cannot be matched to a line.</p>
        </div>
      </div>
    </SheetContent>
  </Sheet>
}
