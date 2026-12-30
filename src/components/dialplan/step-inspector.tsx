import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { editableStepKinds, endpointID, gotoPriority, newStep, stepLabel } from '@/components/dialplan/model'
import type { DialplanStep, ExtensionItem } from '@/types'

export function StepInspector({
  step,
  index,
  total,
  context,
  extensions,
  tenantNumber,
  readOnly,
  onChange,
  onMove,
  onRemove,
}: {
  step: DialplanStep
  index: number
  total: number
  context: string
  extensions: ExtensionItem[]
  tenantNumber: number
  readOnly: boolean
  onChange: (step: DialplanStep) => void
  onMove: (direction: -1 | 1) => void
  onRemove: () => void
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium">Step {index + 1}</h2>
        <div className="flex gap-1">
          <Button type="button" size="sm" variant="outline" disabled={readOnly || index === 0} onClick={() => onMove(-1)}>Up</Button>
          <Button type="button" size="sm" variant="outline" disabled={readOnly || index === total - 1} onClick={() => onMove(1)}>Down</Button>
        </div>
      </div>
      <label className="mt-4 block text-sm font-medium" htmlFor="step-kind">Action</label>
      <select
        id="step-kind"
        className="mt-1.5 h-9 w-full rounded-lg border border-input bg-card px-3 pointer-coarse:h-11 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:opacity-50"
        value={step.kind}
        disabled={readOnly || step.kind === 'unknown'}
        onChange={(event) => onChange(newStep(event.target.value as DialplanStep['kind'], step.context || context, extensions, tenantNumber))}
      >
        {step.kind === 'unknown' && <option value="unknown">{stepLabel('unknown')}</option>}
        {editableStepKinds.map((kind) => <option key={kind} value={kind}>{stepLabel(kind)}</option>)}
      </select>
      <div className="mt-4 space-y-3">
        {step.kind === 'dial' && (
          <>
            <div>
              <Label htmlFor="step-endpoint">Extension</Label>
              <select id="step-endpoint" className="mt-1.5 h-9 w-full rounded-lg border border-input bg-card px-3 pointer-coarse:h-11 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:opacity-50" value={step.endpointId ?? ''} disabled={readOnly} onChange={(event) => onChange({ ...step, endpointId: event.target.value })}>
                <option value="">Choose an extension</option>
                {extensions.map((item) => <option key={item.id} value={endpointID(item.number, tenantNumber)}>{item.number} · {item.name}</option>)}
                {step.endpointId && !extensions.some((item) => endpointID(item.number, tenantNumber) === step.endpointId) && <option value={step.endpointId}>{step.endpointId} · missing</option>}
              </select>
            </div>
            <div>
              <Label htmlFor="step-timeout">Ring for seconds</Label>
              <Input id="step-timeout" className="mt-1.5" type="number" min={5} max={120} disabled={readOnly} value={step.timeout ?? 30} onChange={(event) => onChange({ ...step, timeout: Number(event.target.value) })} />
            </div>
          </>
        )}
        {step.kind === 'playback' && (
          <div>
            <Label htmlFor="step-media">Prompt</Label>
            <Input id="step-media" className="mt-1.5 font-mono" disabled={readOnly} placeholder="hello-world" value={step.media ?? ''} onChange={(event) => onChange({ ...step, media: event.target.value.trim() })} />
            <p className="mt-1.5 text-xs text-muted-foreground">The Asterisk sound name, without spaces.</p>
          </div>
        )}
        {step.kind === 'wait' && (
          <div>
            <Label htmlFor="step-seconds">Seconds</Label>
            <Input id="step-seconds" className="mt-1.5" type="number" min={1} max={30} disabled={readOnly} value={step.seconds ?? 1} onChange={(event) => onChange({ ...step, seconds: Number(event.target.value) })} />
          </div>
        )}
        {step.kind === 'hangup' && (
          <div>
            <Label htmlFor="step-cause">Cause code</Label>
            <Input id="step-cause" className="mt-1.5" type="number" min={0} max={127} disabled={readOnly} value={step.cause ?? 0} onChange={(event) => onChange({ ...step, cause: Number(event.target.value) })} />
            <p className="mt-1.5 text-xs text-muted-foreground">Leave 0 to hang up without a specific cause.</p>
          </div>
        )}
        {step.kind === 'goto' && (
          <>
            <div>
              <Label htmlFor="step-context">Context</Label>
              <Input id="step-context" className="mt-1.5 font-mono" required disabled={readOnly} value={step.context ?? ''} onChange={(event) => onChange({ ...step, context: event.target.value })} />
            </div>
            <div>
              <Label htmlFor="step-destination">Extension</Label>
              <Input id="step-destination" className="mt-1.5 font-mono" required disabled={readOnly} value={step.extension ?? ''} onChange={(event) => onChange({ ...step, extension: event.target.value })} />
            </div>
            <div>
              <Label htmlFor="step-priority">Priority</Label>
              <Input id="step-priority" className="mt-1.5 font-mono" required disabled={readOnly} value={gotoPriority(step)} onChange={(event) => onChange({ ...step, priority: event.target.value, targetStep: undefined })} />
            </div>
            <p className="text-xs text-muted-foreground">All three are required. Asterisk receives them as typed.</p>
          </>
        )}
        {step.kind === 'noop' && (
          <div>
            <Label htmlFor="step-note">Note</Label>
            <Input id="step-note" className="mt-1.5" maxLength={80} disabled={readOnly} placeholder="Heard by no one, kept in the route" value={step.text ?? ''} onChange={(event) => onChange({ ...step, text: event.target.value })} />
          </div>
        )}
        {step.kind === 'answer' && <p className="text-sm text-muted-foreground">Answers the call before the next step.</p>}
        {step.kind === 'unknown' && <p className="text-sm text-muted-foreground">EchoPBX leaves this Asterisk application unchanged.</p>}
      </div>
      <Button type="button" variant="ghost" className="mt-auto text-fault" disabled={readOnly || total === 1} onClick={onRemove}>Remove step</Button>
    </div>
  )
}
