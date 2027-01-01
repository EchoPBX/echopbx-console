import { CheckCircle2, CircleHelp, CircleX, Clock, Info, KeyRound, Pencil, Phone, Plus, RefreshCw, Router, Trash2, TriangleAlert, Wifi } from 'lucide-react'
import { RowActions } from '@/components/row-actions'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { registrationLabel, setupLabel } from '@/lib/lines'
import type { GatewayItem, LineStatus, SIPTrunkItem } from '@/types'

const states = {
  active: { Icon: CheckCircle2, color: 'text-muted-foreground' },
  error: { Icon: TriangleAlert, color: 'text-fault' },
  pending: { Icon: Clock, color: 'text-muted-foreground' },
}

export const registrations = {
  registered: { Icon: Wifi, color: 'text-connected' },
  unregistered: { Icon: CircleX, color: 'text-fault' },
  unknown: { Icon: CircleHelp, color: 'text-muted-foreground' },
}

/** One PSTN gateway, drawn as its ports: each is a line or a place to add one. */
export function GatewayPanel({ gateway, lines, destination, statuses, checking, busy, onDetails, onAdd, onEdit, onPassword, onRetry, onDelete, onRename, onRemove }: {
  gateway: GatewayItem
  lines: SIPTrunkItem[]
  destination: (line: SIPTrunkItem) => string
  /** By line id; absent while checking or when it could not be loaded. */
  statuses: Record<string, LineStatus> | undefined
  checking: boolean
  busy: boolean
  onDetails: (line: SIPTrunkItem) => void
  onAdd: (port: number) => void
  onEdit: (line: SIPTrunkItem) => void
  onPassword: (line: SIPTrunkItem) => void
  onRetry: (line: SIPTrunkItem) => void
  onDelete: (line: SIPTrunkItem) => void
  onRename: () => void
  onRemove: () => void
}) {
  return <section aria-labelledby={`gateway-${gateway.id}`} className="@container rounded-3xl bg-panel-slate p-4 text-white @2xl:p-5">
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white/10 text-signal-amber"><Router className="size-5" /></span>
      <div className="min-w-0 flex-1">
        <h2 id={`gateway-${gateway.id}`} className="truncate text-base font-semibold">{gateway.name}</h2>
        <p className="text-sm text-slate-300">{gateway.model === 'gxw4108' ? 'Grandstream GXW4108' : 'PSTN gateway'} · {lines.length} of {gateway.ports} ports in use</p>
      </div>
      <div className="[&_button]:text-white [&_button:hover]:bg-white/10">
        <RowActions label={gateway.name} actions={[
          { label: 'Edit', disabled: busy, onSelect: onRename },
          { label: 'Delete gateway', destructive: true, disabled: busy || lines.length > 0, hint: lines.length > 0 ? 'Delete its lines first.' : undefined, onSelect: onRemove },
        ]} />
      </div>
    </div>

    <ol className="mt-4 grid grid-cols-2 gap-2 @xl:grid-cols-4 @5xl:grid-cols-8">
      {Array.from({ length: gateway.ports }, (_, index) => index + 1).map(port => {
        const line = lines.find(item => item.port === port)
        return <li key={port} className="min-w-0">
          {line ? <Port line={line} goes={destination(line)} status={statuses?.[line.id]} checking={checking} port={port} busy={busy} onDetails={onDetails} onEdit={onEdit} onPassword={onPassword} onRetry={onRetry} onDelete={onDelete} />
            : <button type="button" disabled={busy} onClick={() => onAdd(port)} aria-label={`Add a line on port ${port}`}
              className="flex h-full min-h-32 w-full flex-col items-center justify-between gap-2 rounded-2xl border border-dashed border-white/25 p-3 text-slate-300 transition-colors hover:border-signal-amber hover:text-white focus-visible:outline-2 focus-visible:outline-signal-amber disabled:opacity-50">
              <span className="self-start font-mono text-xs">{port}</span>
              <Plus aria-hidden="true" className="size-5" />
              <span className="text-xs">Add line</span>
            </button>}
        </li>
      })}
    </ol>
  </section>
}

function Port({ line, goes, status, checking, port, busy, onDetails, onEdit, onPassword, onRetry, onDelete }: {
  line: SIPTrunkItem
  goes: string
  status: LineStatus | undefined
  checking: boolean
  port: number
  busy: boolean
  onDetails: (line: SIPTrunkItem) => void
  onEdit: (line: SIPTrunkItem) => void
  onPassword: (line: SIPTrunkItem) => void
  onRetry: (line: SIPTrunkItem) => void
  onDelete: (line: SIPTrunkItem) => void
}) {
  const { Icon, color } = states[line.provisioningState]
  const registration = registrations[status?.registration ?? 'unknown']
  return <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild>
      <button type="button" aria-label={`Actions for ${line.name}`} aria-describedby={`line-state-${line.id}`} title={`SIP user ${line.authUsername}`}
        className="flex h-full min-h-32 w-full flex-col gap-1 rounded-2xl bg-card p-3 text-left text-foreground transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-signal-amber motion-reduce:transform-none">
        <span className="flex w-full items-center justify-between">
          <span className="font-mono text-xs text-muted-foreground">{port}</span>
          <Phone aria-hidden="true" className={`size-4 ${registration.color}`} />
        </span>
        <span className="line-clamp-2 flex-1 text-sm font-semibold [overflow-wrap:anywhere]">{line.name}</span>
        <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{goes}</span>
        <span id={`line-state-${line.id}`} className="flex flex-col gap-1">
          <span className={`flex items-center gap-1 text-xs font-medium ${color}`}><Icon aria-hidden="true" className="size-3.5" />{setupLabel[line.provisioningState]}</span>
          <span className={`flex items-center gap-1 text-xs font-medium ${registration.color}`}><registration.Icon aria-hidden="true" className="size-3.5 shrink-0" />{checking ? 'Checking…' : registrationLabel(status)}</span>
        </span>
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="w-auto min-w-48">
      <DropdownMenuItem onSelect={() => onDetails(line)}><Info />Registration details</DropdownMenuItem>
      <DropdownMenuItem disabled={busy} onSelect={() => onEdit(line)}><Pencil />Edit</DropdownMenuItem>
      <DropdownMenuItem disabled={busy} onSelect={() => onPassword(line)}><KeyRound />New password</DropdownMenuItem>
      {line.provisioningState !== 'active' && <DropdownMenuItem disabled={busy} onSelect={() => onRetry(line)}><RefreshCw />Retry</DropdownMenuItem>}
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" disabled={busy} onSelect={() => onDelete(line)}><Trash2 />Delete line</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
}
