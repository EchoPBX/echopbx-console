import { memo } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import type { RouteFlowNode, StartFlowNode, StepFlowNode } from '@/components/dialplan/model'

function Handles() {
  return (
    <>
      <Handle type="target" position={Position.Top} className="!size-2 !border-0 !bg-[#8aa0b0]" />
      <Handle type="source" position={Position.Bottom} className="!size-2 !border-0 !bg-[#147d67]" />
    </>
  )
}

function RouteNodeView({ data }: NodeProps<RouteFlowNode>) {
  return (
    <div className={`w-[260px] cursor-pointer rounded-xl border bg-card px-3 py-2.5 shadow-sm ${data.readOnly ? 'border-dashed border-border' : 'border-border hover:border-connected'}`}>
      <Handles />
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-sm font-medium">{data.extension}</span>
        <span className="text-[11px] text-muted-foreground">{data.detail}</span>
      </div>
      <p className="mt-1 truncate text-sm text-foreground">{data.name}</p>
      {data.note && <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-muted-foreground">{data.note}</p>}
    </div>
  )
}

function StepNodeView({ data, selected }: NodeProps<StepFlowNode>) {
  return (
    <div className={`w-[260px] rounded-xl border bg-card px-3 py-2.5 shadow-sm ${selected ? 'border-connected ring-2 ring-connected/25' : 'border-border'} ${data.unreachable ? 'opacity-55' : ''}`}>
      <Handles />
      <div className="flex items-center gap-2">
        <span className="flex size-5 items-center justify-center rounded-full bg-secondary font-mono text-[11px] text-secondary-foreground">{data.index + 1}</span>
        <span className="text-sm font-medium">{data.title}</span>
      </div>
      {data.fields ? (
        <dl className="mt-2 space-y-1 pl-7">
          {data.fields.map((field) => (
            <div key={field.label} className="flex items-baseline justify-between gap-3">
              <dt className="text-[11px] text-muted-foreground">{field.label}</dt>
              <dd className="truncate font-mono text-xs">{field.value}</dd>
            </div>
          ))}
        </dl>
      ) : <p className="mt-1 truncate pl-7 text-xs text-muted-foreground">{data.detail}</p>}
      {data.unreachable && <p className="mt-1 pl-7 text-[11px] text-signal-amber">Not reached</p>}
    </div>
  )
}

function StartNodeView({ data }: NodeProps<StartFlowNode>) {
  return (
    <div className="w-[260px] rounded-xl border border-connected bg-accent px-3 py-2.5">
      <Handle type="source" position={Position.Bottom} className="!size-2 !border-0 !bg-[#147d67]" />
      <p className="text-[11px] font-medium uppercase tracking-wide text-connected">Start</p>
      <p className="mt-1 text-sm">Call arrives</p>
      <p className="mt-1 truncate font-mono text-xs text-muted-foreground">{data.context} / {data.extension}</p>
    </div>
  )
}

export const RouteNode = memo(RouteNodeView)
export const StepNode = memo(StepNodeView)
export const StartNode = memo(StartNodeView)
