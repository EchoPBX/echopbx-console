import { Clock3, Mic, MicOff, PhoneCall, PhoneOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useCallDuration } from '@/hooks/use-call-duration'
import type { CallInfo, PhoneState } from '@/lib/softphone'

export const callPeer = (call: CallInfo) => call.direction === 'outgoing' ? call.to : call.from

export function callLabel(state: PhoneState): string {
  return state === 'ringing' ? 'Incoming call' : state === 'in_call' ? 'In call' : state === 'ending' ? 'Ending call' : state === 'reconnecting' ? 'Reconnecting' : state === 'error' ? 'Connection problem' : 'Calling'
}

export function ActiveCallBanner({ call, state, muted, message, onAnswer, onHangup, onToggleMute }: { call: CallInfo; state: PhoneState; muted: boolean; message: string; onAnswer: () => void; onHangup: () => void; onToggleMute: () => void }) {
  const duration = useCallDuration(call.startedAt)
  return (
    <section aria-label="Current call" className="sticky top-0 z-40 mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-control-room px-4 py-3 text-white shadow-lg">
      <span aria-hidden="true" className={`size-2 rounded-full ${state === 'ringing' ? 'motion-safe:animate-pulse bg-signal-amber' : 'bg-connected'}`} />
      <span role="status" className="font-medium">{callLabel(state)}</span>
      <span className="font-mono text-sm text-slate-300">{call.from} → {call.to}</span>
      {duration && <span className="flex items-center gap-1.5 font-mono text-sm tabular-nums"><Clock3 className="size-4" />{duration}</span>}
      {message && <span role="alert" className="basis-full text-xs text-red-100">{message}</span>}
      <div className="ml-auto flex items-center gap-2">
        {state === 'ringing' && <Button size="sm" className="bg-connected text-white hover:bg-connected/90" onClick={onAnswer}><PhoneCall />Answer</Button>}
        {state === 'in_call' && <Button variant="ghost" size="sm" className="text-white hover:bg-white/10 hover:text-white" onClick={onToggleMute}>
          {muted ? <MicOff /> : <Mic />}{muted ? 'Unmute' : 'Mute'}
        </Button>}
        <Button size="sm" className="bg-fault text-white hover:bg-fault/90" onClick={onHangup} disabled={state === 'ending'}>
          <PhoneOff />{state === 'ringing' ? 'Decline' : 'End call'}
        </Button>
      </div>
    </section>
  )
}
