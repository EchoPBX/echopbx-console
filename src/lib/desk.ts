import type { CallInfo, CallOutcome, LineState } from '@/lib/softphone'
import type { CallRecordItem, ContactItem } from '@/types'

/** The one answer to "can this line take calls?", shared by the desk, header and panel. */
export function lineStatus(state: LineState): 'Ready' | 'Connecting' | 'Reconnecting' | 'Disconnected' | 'Not connected' {
  return state === 'registered' ? 'Ready'
    : state === 'connecting' || state === 'registering' ? 'Connecting'
    : state === 'reconnecting' ? 'Reconnecting'
    : state === 'error' ? 'Disconnected'
    : 'Not connected'
}

export const callPeer = (call: CallInfo) => call.direction === 'outgoing' ? call.to : call.from

export function callLabel(call: CallInfo): string {
  if (call.phase === 'active' && call.transferring) return 'Transferring…'
  if (call.phase === 'active' && call.held) return 'On hold'
  return { incoming: 'Incoming call', answering: 'Connecting…', calling: 'Calling', ringing: 'Ringing', active: 'In call', ending: 'Ending call' }[call.phase]
}

export function partyName(number: string, contacts: ContactItem[]): string {
  if (number === 'anonymous') return 'Unknown caller'
  return contacts.find(contact => contact.number === number)?.name ?? ''
}

/** "Ana · 2001" when the number is in the address book, otherwise the number. */
export function partyLabel(number: string, contacts: ContactItem[]): string {
  const name = partyName(number, contacts)
  return number === 'anonymous' ? name : name ? `${name} · ${number}` : number
}

export function matchContacts(query: string, contacts: ContactItem[]): ContactItem[] {
  const needle = query.trim().toLocaleLowerCase()
  if (!needle) return []
  return contacts.filter(contact => contact.name.toLocaleLowerCase().includes(needle) || contact.number.includes(needle)).slice(0, 5)
}

/** What is stored for a finished call, or null when it should not appear in this account's history. */
export function dispositionFor(direction: CallRecordItem['direction'], outcome: CallOutcome): CallRecordItem['disposition'] | null {
  if (outcome === 'elsewhere') return null
  if (outcome === 'answered') return 'answered'
  // The gateway has no "declined": an incoming call stored as cancelled was turned down.
  if (direction === 'incoming') return outcome === 'declined' ? 'cancelled' : 'missed'
  return outcome === 'failed' ? 'failed' : 'cancelled'
}

export function resultLabel(direction: CallRecordItem['direction'], disposition: CallRecordItem['disposition']): string {
  if (disposition === 'cancelled') return direction === 'incoming' ? 'Declined' : 'No answer'
  return { answered: 'Answered', missed: 'Missed', failed: 'Failed' }[disposition]
}

export function callTime(value: string, now = new Date()): string {
  const date = new Date(value)
  const day = (item: Date) => new Date(item.getFullYear(), item.getMonth(), item.getDate()).getTime()
  const age = Math.round((day(now) - day(date)) / 86_400_000)
  const time = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  if (age === 0) return `Today, ${time}`
  if (age === 1) return `Yesterday, ${time}`
  const full = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })
  return `${full}, ${time}`
}

/** The whole system in a word, without saying what it is made of. */
export type SystemHealth = 'checking' | 'ok' | 'degraded' | 'down'

export function deskSummary(calls: CallRecordItem[]): { answered: number; missed: number; seconds: number } {
  const answered = calls.filter(call => call.disposition === 'answered')
  return {
    answered: answered.length,
    missed: calls.filter(call => call.disposition === 'missed').length,
    seconds: answered.reduce((sum, call) => sum + Math.max(0, Math.round((Date.parse(call.endedAt) - Date.parse(call.startedAt)) / 1000)), 0),
  }
}

export function talkTime(seconds: number): string {
  const minutes = Math.ceil(seconds / 60)
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

export function greeting(now: Date): string {
  const hour = now.getHours()
  return hour < 12 ? 'Good morning' : hour < 19 ? 'Good afternoon' : 'Good evening'
}
