import { useEffect, useState } from 'react'
import { Clock3, Mic, MicOff, PhoneCall, PhoneOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { CallInfo, PhoneState } from '@/lib/softphone'

export function ActiveCallBanner({ call, state, muted, message, onAnswer, onHangup, onToggleMute }: { call: CallInfo; state: PhoneState; muted: boolean; message: string; onAnswer: () => void; onHangup: () => void; onToggleMute: () => void }) {
  const [seconds, setSeconds] = useState(() => call.startedAt ? Math.floor((Date.now() - call.startedAt) / 1000) : 0)
  useEffect(() => {
    if (!call.startedAt) return
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - call.startedAt!) / 1000)), 1000)
    return () => window.clearInterval(timer)
  }, [call.startedAt])
  const duration = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
  const label = state === 'ringing' ? 'Incoming call' : state === 'in_call' ? 'In call' : state === 'ending' ? 'Ending call' : state === 'reconnecting' ? 'Reconnecting' : state === 'error' ? 'Connection problem' : 'Calling'
  return (
    <section aria-live="polite" className="mb-5 flex flex-wrap items-center gap-3 rounded-xl bg-control-room px-4 py-3 text-white">
      <span className={`size-2 rounded-full ${state === 'ringing' ? 'motion-safe:animate-pulse bg-signal-amber' : 'bg-connected'}`} />
      <span className="font-medium">{label}</span>
      <span className="font-mono text-sm text-slate-300">{call.from} → {call.to}</span>
      {message && <span role="alert" className="basis-full text-xs text-red-100 sm:basis-auto">{message}</span>}
      {call.startedAt !== null && (
        <span className="ml-auto flex items-center gap-1.5 font-mono text-sm">
          <Clock3 className="size-4" />{duration}
        </span>
      )}
      <div className={`ml-auto flex items-center gap-2 ${call.startedAt !== null ? 'ml-0' : ''}`}>
        {state === 'ringing' ? (
          <Button size="sm" className="gap-2 bg-connected text-white hover:bg-connected/90" onClick={onAnswer}>
            <PhoneCall className="size-4" />Answer
          </Button>
        ) : state === 'in_call' ? (
          <Button variant="ghost" size="sm" className="gap-2 text-white hover:bg-white/10 hover:text-white" onClick={onToggleMute}>
            {muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}{muted ? 'Unmute' : 'Mute'}
          </Button>
        ) : null}
        <Button variant="destructive" size="sm" className="gap-2" onClick={onHangup} disabled={state === 'ending'}>
          <PhoneOff className="size-4" />{state === 'ringing' ? 'Decline' : 'End call'}
        </Button>
      </div>
    </section>
  )
}

