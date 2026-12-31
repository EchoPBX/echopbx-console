import { Clock3, Mic, MicOff, Pause, PhoneCall, PhoneForwarded, PhoneOff, Play, Volume2 } from 'lucide-react'
import { TransferForm, type CallControls } from '@/components/phone/transfer-form'
import { Button } from '@/components/ui/button'
import { useCallDuration } from '@/hooks/use-call-duration'
import { callLabel } from '@/lib/desk'
import type { CallInfo } from '@/lib/softphone'

export function hangupLabel(call: CallInfo): string {
  if (call.phase === 'incoming') return 'Decline'
  return call.phase === 'calling' || call.phase === 'ringing' ? 'Cancel call' : 'End call'
}

export function ActiveCallBanner({ call, party, muted, message, onAnswer, onHangup, onToggleMute, onEnableSound, controls }: { call: CallInfo; party: string; muted: boolean; message: string; onAnswer: () => void; onHangup: () => void; onToggleMute: () => void; onEnableSound: () => void; controls: CallControls }) {
  const duration = useCallDuration(call.startedAt)
  return (
    <section aria-label="Current call" className="sticky top-0 z-40 mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-control-room px-4 py-3 text-white shadow-lg">
      <span aria-hidden="true" className={`size-2 rounded-full ${call.phase === 'incoming' ? 'motion-safe:animate-pulse bg-signal-amber' : 'bg-connected'}`} />
      <span className="font-medium">{callLabel(call)}</span>
      <span className="min-w-0 text-sm break-all text-slate-200">{party}</span>
      {duration && <span className="flex items-center gap-1.5 font-mono text-sm tabular-nums"><Clock3 className="size-4" />{duration}</span>}
      {message && <span role="alert" className="basis-full text-xs text-red-100">{message}</span>}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {call.audioBlocked && <Button size="sm" className="bg-signal-amber text-control-room hover:bg-signal-amber/90" onClick={onEnableSound}><Volume2 />Enable sound</Button>}
        {call.phase === 'incoming' && <Button size="sm" className="bg-connected text-white hover:bg-connected/90" aria-keyshortcuts="Alt+Shift+A" onClick={onAnswer}><PhoneCall />Answer</Button>}
        {call.phase === 'active' && <Button variant="ghost" size="sm" className="text-white hover:bg-white/10 hover:text-white" aria-pressed={muted} aria-keyshortcuts="Alt+Shift+M" onClick={onToggleMute}>
          {muted ? <MicOff /> : <Mic />}{muted ? 'Unmute' : 'Mute'}
        </Button>}
        {call.phase === 'active' && controls.canTransfer && <>
          <Button variant="ghost" size="sm" className="text-white hover:bg-white/10 hover:text-white" aria-keyshortcuts="Alt+Shift+P" disabled={call.holdPending || call.transferring} onClick={controls.onToggleHold}>
            {call.held ? <Play /> : <Pause />}{call.held ? 'Resume' : 'Hold'}
          </Button>
          <Button variant="ghost" size="sm" className="text-white hover:bg-white/10 hover:text-white" aria-keyshortcuts="Alt+Shift+T" aria-expanded={controls.transferOpen} onClick={() => controls.setTransferOpen(!controls.transferOpen)}><PhoneForwarded />Transfer</Button>
        </>}
        <Button size="sm" className="bg-fault text-white hover:bg-fault/90" aria-keyshortcuts="Alt+Shift+H" onClick={onHangup} disabled={call.phase === 'ending'}>
          <PhoneOff />{hangupLabel(call)}
        </Button>
      </div>
      {call.phase === 'active' && controls.transferOpen && <TransferForm controls={controls} busy={Boolean(call.transferring)} />}
    </section>
  )
}
