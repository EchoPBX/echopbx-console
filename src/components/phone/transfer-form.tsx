import { useState, type FormEvent } from 'react'
import { PhoneForwarded } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { matchContacts } from '@/lib/desk'
import { normalizeDialNumber } from '@/lib/softphone'
import type { ContactItem } from '@/types'

/** What a connected call offers beyond mute and hang up. */
export type CallControls = {
  /** Hold and transfer need the right to place calls. */
  canTransfer: boolean
  onToggleHold: () => void
  transferOpen: boolean
  setTransferOpen: (open: boolean) => void
  onTransfer: (destination: string) => void
  contacts: ContactItem[]
}

/** Sends the caller straight to another extension. Sits on the dark call surfaces. */
export function TransferForm({ controls, busy }: { controls: CallControls; busy: boolean }) {
  const [value, setValue] = useState('')
  const [problem, setProblem] = useState('')
  const byName = /\p{L}/u.test(value)
  const matches = matchContacts(value, controls.contacts).filter(contact => contact.number !== value.trim())
  const change = (next: string) => { setValue(next.slice(0, 80)); setProblem('') }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const destination = byName ? (matches.length === 1 ? matches[0].number : '') : normalizeDialNumber(value)
    if (destination) return controls.onTransfer(destination)
    setProblem(byName ? (matches.length ? 'Pick one of the contacts below.' : 'No contact has that name.') : 'Enter an extension number.')
  }
  return <form onSubmit={submit} className="w-full space-y-2">
    <div className="flex gap-2">
      <Input autoFocus aria-label="Transfer to extension or contact" autoComplete="off" placeholder="Extension or name" value={value} onChange={event => change(event.target.value)} className="min-w-0 border-white/40 bg-white/5 text-white placeholder:text-slate-300 focus-visible:border-signal-amber focus-visible:ring-signal-amber" />
      <Button type="submit" disabled={busy || !value.trim()} className="bg-signal-amber text-control-room hover:bg-signal-amber/90"><PhoneForwarded />{busy ? 'Transferring…' : 'Transfer now'}</Button>
    </div>
    <p role={problem ? 'alert' : undefined} className={`text-xs ${problem ? 'text-red-100' : 'text-slate-300'}`}>{problem || 'The caller goes straight there and your call ends. Extensions only, not outside numbers.'}</p>
    {matches.length > 0 && <ul aria-label="Matching contacts" className="divide-y divide-white/10 rounded-lg border border-white/20">
      {matches.map(contact => <li key={contact.id}>
        <button type="button" className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-signal-amber focus-visible:outline-none pointer-coarse:min-h-11" onClick={() => change(contact.number)}>
          <span className="truncate font-medium">{contact.name}</span><span className="font-mono text-slate-300">{contact.number}</span>
        </button>
      </li>)}
    </ul>}
    <Button type="button" variant="ghost" size="sm" className="text-white hover:bg-white/10 hover:text-white" onClick={() => controls.setTransferOpen(false)}>Cancel transfer</Button>
  </form>
}
