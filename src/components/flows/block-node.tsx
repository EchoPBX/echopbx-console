import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { Clock, Grid3x3, Hash, ListOrdered, LogOut, PhoneIncoming, PhoneOff, PhoneOutgoing, Repeat, Split, TriangleAlert, Undo2, Users, Volume2, type LucideIcon } from 'lucide-react'
import { blockLabels, type BlockType, type FlowBlock } from '@/lib/flows'

export const blockIcons: Record<BlockType, { Icon: LucideIcon; tint: string }> = {
  start: { Icon: PhoneIncoming, tint: 'bg-connected text-white' },
  ring: { Icon: Users, tint: 'bg-sky-100 text-sky-800' },
  menu: { Icon: Grid3x3, tint: 'bg-violet-100 text-violet-800' },
  ask: { Icon: Hash, tint: 'bg-indigo-100 text-indigo-800' },
  call: { Icon: PhoneOutgoing, tint: 'bg-orange-100 text-orange-800' },
  if: { Icon: Split, tint: 'bg-teal-100 text-teal-800' },
  repeat: { Icon: Repeat, tint: 'bg-fuchsia-100 text-fuchsia-800' },
  hours: { Icon: Clock, tint: 'bg-signal-amber/25 text-missed' },
  play: { Icon: Volume2, tint: 'bg-connected/15 text-connected' },
  hangup: { Icon: PhoneOff, tint: 'bg-rose-100 text-rose-800' },
  queue: { Icon: ListOrdered, tint: 'bg-cyan-100 text-cyan-800' },
  back: { Icon: Undo2, tint: 'bg-cyan-50 text-cyan-800' },
  leave: { Icon: LogOut, tint: 'bg-cyan-50 text-cyan-800' },
}

export type BlockData = { block: FlowBlock; summary: string; problem: string; exits: { id: string; label: string }[]; hangsUp: string[] }
export type BlockFlowNode = Node<BlockData, 'block'>

const handle = '!size-3.5 !border-2 !border-card !bg-panel-slate'

/** One block of a flow: it is entered on the left and left by its exits on the right. */
export function BlockNode({ data, selected }: NodeProps<BlockFlowNode>) {
  const { Icon, tint } = blockIcons[data.block.type]
  return <div className={`w-60 rounded-2xl border bg-card text-left shadow-md ${selected ? 'border-signal-amber ring-3 ring-signal-amber/40' : data.problem ? 'border-fault/50' : 'border-border'}`}>
    {data.block.type !== 'start' && <Handle type="target" position={Position.Left} className={handle} />}
    <div className="flex items-center gap-2.5 p-3">
      <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-xl ${tint}`}><Icon className="size-4" /></span>
      <div className="min-w-0">
        <p className="text-sm font-semibold">{blockLabels[data.block.type]}</p>
        {data.problem ? <p className="flex items-center gap-1 text-xs text-fault"><TriangleAlert aria-hidden="true" className="size-3 shrink-0" />{data.problem}</p>
          : data.summary && <p className="truncate text-xs text-muted-foreground">{data.summary}</p>}
      </div>
    </div>
    {data.exits.length > 0 && <ul className="border-t border-border py-1">
      {data.exits.map(exit => <li key={exit.id} className="relative px-3 py-1 text-right text-xs font-medium text-muted-foreground">
        {exit.label}
        {data.hangsUp.includes(exit.id) && <span className="block text-fault">Callers will be hung up</span>}
        <Handle type="source" id={exit.id} position={Position.Right} className={handle} />
      </li>)}
    </ul>}
  </div>
}
