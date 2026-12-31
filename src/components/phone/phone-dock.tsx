import { useState, type FormEvent } from 'react'
import { Delete, Mic, MicOff, Pause, PhoneCall, PhoneForwarded, PhoneOff, Play, Volume2 } from 'lucide-react'
import { TransferForm, type CallControls } from '@/components/phone/transfer-form'
import { hangupLabel } from '@/components/phone/active-call-banner'
import { keys } from '@/components/phone/keypad'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useCallDuration } from '@/hooks/use-call-duration'
import { callLabel } from '@/lib/desk'
import type { CallInfo } from '@/lib/softphone'

type DockProps = {
  number: string
  setNumber: (value: string) => void
  sentTones: string
  onPressKey: (digit: string) => void
  call: CallInfo | null
  party: string
  muted: boolean
  message: string
  canDial: boolean
  dialBlocked: string
  controls: CallControls
  onEnableSound: () => void
  onCall: (destination: string) => void
  onAnswer: () => void
  onHangup: () => void
  onToggleMute: () => void
}

/** The phone itself. What it offers follows the call: dial, answer or decline, end, mute. */
export function PhoneDock({ number, setNumber, sentTones, onPressKey, call, party, muted, message, canDial, dialBlocked, controls, onEnableSound, onCall, onAnswer, onHangup, onToggleMute }: DockProps) {
  const duration = useCallDuration(call?.startedAt ?? null)
  const [touched, setTouched] = useState(false)
  // The desk shares this value and also accepts a contact's name there.
  const digits = /\p{L}/u.test(number) ? '' : number
  const talking = call?.phase === 'active'
  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTouched(true)
    if (canDial && digits.trim()) onCall(digits)
  }
  const keypad = <div role="group" className="grid grid-cols-3 gap-2" aria-label={talking ? 'Send tones' : 'Dial keypad'}>
    {keys.map(([digit, letters]) => (
      <Button key={digit} type="button" variant="ghost" aria-label={talking ? `Send ${digit}` : digit} onClick={() => onPressKey(digit)} className="h-[52px] flex-col gap-0 rounded-xl bg-white/[0.06] text-white hover:bg-white/[0.12] hover:text-white pointer-coarse:h-[52px]">
        <span className="font-mono text-lg leading-5">{digit}</span>
        <span className="min-h-3 text-[9px] tracking-[0.16em] text-slate-300">{letters}</span>
      </Button>
    ))}
  </div>

  return <section aria-label="Web phone" className="space-y-4 rounded-xl bg-panel-slate p-4 text-white">
    {message && <p role="alert" className="rounded-lg border border-red-300/20 bg-red-500/10 p-2.5 text-xs leading-5 text-red-100">{message}</p>}
    {call ? <>
      <div className="text-center">
        <p className="text-sm text-slate-300">{callLabel(call)}</p>
        <p className="mt-1 text-2xl break-words">{party}</p>
        {duration && <p className="mt-1 font-mono text-sm tabular-nums text-slate-300">{duration}</p>}
      </div>
      {talking && !call.held && !controls.transferOpen && <>
        <p className="min-h-6 truncate text-center font-mono tracking-[0.18em]" aria-live="polite">{sentTones}</p>
        {keypad}
      </>}
      {talking && controls.transferOpen && <TransferForm controls={controls} busy={Boolean(call.transferring)} />}
      <div className="grid grid-cols-2 gap-2">
        {talking && controls.canTransfer && <>
          <Button type="button" variant="ghost" className="h-11 bg-white/10 text-white hover:bg-white/15 hover:text-white" disabled={call.holdPending || call.transferring} onClick={controls.onToggleHold}>{call.held ? <Play /> : <Pause />}{call.held ? 'Resume' : 'Hold'}</Button>
          <Button type="button" variant="ghost" className="h-11 bg-white/10 text-white hover:bg-white/15 hover:text-white" aria-expanded={controls.transferOpen} onClick={() => controls.setTransferOpen(!controls.transferOpen)}><PhoneForwarded />Transfer</Button>
        </>}
        {call.audioBlocked && <Button type="button" className="col-span-2 h-11 bg-signal-amber text-control-room hover:bg-signal-amber/90" onClick={onEnableSound}><Volume2 />Enable sound</Button>}
        {call.phase === 'incoming' && <Button type="button" className="h-11 bg-connected text-white hover:bg-connected/90" onClick={onAnswer}><PhoneCall />Answer</Button>}
        {talking && <Button type="button" variant="ghost" className="h-11 bg-white/10 text-white hover:bg-white/15 hover:text-white" aria-pressed={muted} onClick={onToggleMute}>{muted ? <MicOff /> : <Mic />}{muted ? 'Unmute' : 'Mute'}</Button>}
        <Button type="button" className={`h-11 bg-fault text-white hover:bg-fault/90 ${call.phase === 'incoming' || talking ? '' : 'col-span-2'}`} disabled={call.phase === 'ending'} onClick={onHangup}>
          <PhoneOff />{hangupLabel(call)}
        </Button>
      </div>
    </> : <form onSubmit={submit} className="space-y-4">
      <div className="relative">
        <label htmlFor="dial-number" className="sr-only">Phone number to call</label>
        <Input id="dial-number" inputMode="tel" autoComplete="tel" placeholder="Enter a number" value={digits}
          onChange={event => setNumber(event.target.value.replace(/[^\d+*#() -]/g, '').slice(0, 32))}
          className="h-12 border-white/20 bg-white/5 pr-12 font-mono text-lg text-white placeholder:text-slate-300 focus-visible:border-signal-amber focus-visible:ring-signal-amber pointer-coarse:h-12" />
        <Button type="button" variant="ghost" size="icon" aria-label="Delete last digit" disabled={!digits} onClick={() => setNumber(digits.slice(0, -1))} className="absolute top-0.5 right-0.5 size-11 text-slate-300 hover:bg-white/10 hover:text-white">
          <Delete />
        </Button>
      </div>
      {keypad}
      <Button type="submit" disabled={!canDial || !digits.trim()} className="h-11 w-full bg-signal-amber text-control-room hover:bg-signal-amber/90 disabled:bg-white/10 disabled:text-slate-300">
        <PhoneCall />Call
      </Button>
      <p className="text-center text-xs leading-5 text-slate-300" role={touched && !canDial ? 'alert' : undefined}>{canDial ? 'Type a number or use the keypad.' : `${dialBlocked}.`}</p>
    </form>}
  </section>
}
