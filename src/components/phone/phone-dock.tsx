import { useState } from 'react'
import { Delete, PhoneCall, PhoneOff } from 'lucide-react'
import { keys } from '@/components/phone/keypad'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { PhoneState } from '@/lib/softphone'
import type { ExtensionItem } from '@/types'

export function PhoneDock({ number, setNumber, sentTones, sendingTones, onPressKey, phoneState, phoneMessage, extension, registeredExtensions, onSelectExtension, onCall, onHangup, canPlaceCalls }: { number: string; setNumber: (value: string) => void; sentTones: string; sendingTones: boolean; onPressKey: (digit: string) => void; phoneState: PhoneState; phoneMessage: string; extension: ExtensionItem; registeredExtensions: ExtensionItem[]; onSelectExtension: (id: string) => void; onCall: (extension: ExtensionItem, destination: string) => Promise<void>; onHangup: () => void; canPlaceCalls: boolean }) {
  const [dialError,setDialError]=useState('')
  const busy=['connecting','reconnecting','registering','calling','ringing','ending'].includes(phoneState)
  const statusLabel=phoneState==='registered'?'Ready':phoneState==='in_call'?'In call':phoneState==='offline'?'Offline':phoneState==='error'?'Unavailable':phoneState[0].toUpperCase()+phoneState.slice(1)
  return (
    <Card className="phone-dock sticky top-6 overflow-hidden border-0 bg-panel-slate text-white shadow-lg shadow-slate-900/10">
      <CardHeader className="pb-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base text-white">Web phone</CardTitle>
            <CardDescription className="mt-1 text-slate-300">{registeredExtensions.length > 1 ? 'Choose a registered line.' : `${extension.number} · ${extension.name}`}</CardDescription>
          </div>
          <Badge className="border border-white/10 bg-white/10 text-slate-200">{statusLabel}</Badge>
        </div>
        {(phoneMessage||dialError)&&<p role="alert" className="rounded-lg border border-red-300/20 bg-red-500/10 p-2.5 text-xs leading-5 text-red-100">{dialError||phoneMessage}</p>}
      </CardHeader>
      <CardContent className="space-y-4">
        {registeredExtensions.length > 1 && <div>
          <label htmlFor="registered-line" className="mb-2 block text-xs font-medium text-slate-300">Registered line</label>
          <Select value={extension.id} onValueChange={onSelectExtension}>
            <SelectTrigger id="registered-line" className="h-10 w-full rounded-xl border-white/15 bg-white/5 text-slate-200 focus-visible:border-signal-amber focus-visible:ring-signal-amber"><SelectValue /></SelectTrigger>
            <SelectContent align="start" className="border-white/10 bg-panel-slate text-white">{registeredExtensions.map(item => <SelectItem key={item.id} value={item.id} className="focus:bg-white/10 focus:text-white">{item.number} · {item.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>}
        {sendingTones ? (
          <div className="flex h-12 items-center rounded-xl border border-white/15 bg-white/5 px-4">
            <p className="min-w-0 flex-1 truncate font-mono text-lg tracking-[0.18em] text-white" aria-live="polite">{sentTones || ' '}</p>
            <span className="text-[11px] uppercase tracking-[0.14em] text-slate-400">Tones</span>
          </div>
        ) : (
          <div className="relative">
            <label htmlFor="dial-number" className="sr-only">Phone number to call</label>
            <Input
              id="dial-number"
              inputMode="tel"
              autoComplete="tel"
              placeholder="Enter a number"
              value={number}
              onChange={(event) => setNumber(event.target.value.replace(/[^\d+*#() -]/g, '').slice(0, 32))}
              className="h-12 border-white/15 bg-white/5 pr-11 font-mono text-lg text-white placeholder:text-slate-400 focus-visible:ring-signal-amber"
            />
            <Button type="button" variant="ghost" size="icon" aria-label="Delete last digit" disabled={!number} onClick={() => setNumber(number.slice(0, -1))} className="absolute right-1 top-1 size-10 text-slate-300 hover:bg-white/10 hover:text-white">
              <Delete />
            </Button>
          </div>
        )}
        <div className="grid grid-cols-3 gap-2" aria-label={sendingTones ? 'Send tones' : 'Dial keypad'}>
          {keys.map(([digit, letters]) => (
            <Button key={digit} type="button" variant="ghost" aria-label={sendingTones ? `Send ${digit}` : digit} onClick={() => onPressKey(digit)} className="h-[54px] flex-col gap-0 rounded-xl bg-white/[0.06] text-white hover:bg-white/[0.12]">
              <span className="font-mono text-lg leading-5">{digit}</span>
              <span className="min-h-3 text-[8px] tracking-[0.16em] text-slate-400">{letters}</span>
            </Button>
          ))}
        </div>
        {sendingTones ? (
          <Button type="button" variant="destructive" onClick={onHangup} className="h-11 w-full gap-2">
            <PhoneOff className="size-4" /> End call
          </Button>
        ) : (
          <Button type="button" disabled={!canPlaceCalls||!number.trim()||busy} onClick={()=>{setDialError('');void onCall(extension,number).catch((error)=>setDialError(error instanceof Error?error.message:'Could not start call'))}} className="h-11 w-full gap-2 bg-signal-amber text-control-room hover:bg-signal-amber/90 disabled:bg-white/10 disabled:text-slate-400">
            <PhoneCall className="size-4" /> Call
          </Button>
        )}
        <p className="text-center text-xs leading-5 text-slate-300">{sendingTones ? 'These keys send tones to the other party.' : 'Type a number or use the keypad.'}</p>
      </CardContent>
    </Card>
  )
}
