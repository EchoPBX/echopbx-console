import { describe, expect, test } from 'bun:test'
import { callLabel, callTime, deskSummary, dispositionFor, greeting, talkTime, lineStatus, matchContacts, partyLabel, resultLabel } from '../src/lib/desk'

const contacts = [{ id: '1', name: 'Ana Ruiz', number: '2001' }, { id: '2', name: 'Ben', number: '+34600000000' }] as never

describe('call desk helpers', () => {
  test('only a registered line is ready', () => {
    expect(lineStatus('registered')).toBe('Ready')
    expect(lineStatus('reconnecting')).toBe('Reconnecting')
    expect(lineStatus('error')).toBe('Disconnected')
    expect(lineStatus('offline')).toBe('Not connected')
  })

  test('says when a call is on hold', () => {
    expect(callLabel({ phase: 'active', held: true } as never)).toBe('On hold')
  })

  test('names a caller from the address book', () => {
    expect(partyLabel('2001', contacts)).toBe('Ana Ruiz · 2001')
    expect(partyLabel('2002', contacts)).toBe('2002')
    expect(partyLabel('anonymous', contacts)).toBe('Unknown caller')
  })

  test('finds contacts by part of a name or number', () => {
    expect(matchContacts('ana', contacts).map(item => item.number)).toEqual(['2001'])
    expect(matchContacts('600', contacts).map(item => item.name)).toEqual(['Ben'])
    expect(matchContacts('  ', contacts)).toEqual([])
  })

  test('records what really happened to a call', () => {
    expect(dispositionFor('incoming', 'declined')).toBe('cancelled')
    expect(resultLabel('incoming', 'cancelled')).toBe('Declined')
    expect(dispositionFor('incoming', 'elsewhere')).toBeNull()
    expect(dispositionFor('outgoing', 'failed')).toBe('failed')
    expect(resultLabel('outgoing', 'cancelled')).toBe('No answer')
  })

  test('says today, yesterday, and the year when it is not this one', () => {
    const now = new Date(2026, 11, 31, 12)
    expect(callTime(new Date(2026, 11, 31, 9).toISOString(), now)).toStartWith('Today, ')
    expect(callTime(new Date(2026, 11, 30, 23).toISOString(), now)).toStartWith('Yesterday, ')
    expect(callTime(new Date(2025, 0, 5).toISOString(), now)).toContain('2025')
  })
})

describe('call desk summary', () => {
  const call = (disposition: string, seconds: number) => ({ disposition, startedAt: new Date(0).toISOString(), endedAt: new Date(seconds * 1000).toISOString() }) as never

  test('counts answered and missed calls and only the time spent talking', () => {
    expect(deskSummary([call('answered', 90), call('answered', 30), call('missed', 25), call('cancelled', 10)])).toEqual({ answered: 2, missed: 1, seconds: 120 })
  })

  test('writes talking time in minutes, then hours', () => {
    expect(talkTime(0)).toBe('0 min')
    expect(talkTime(59)).toBe('1 min')
    expect(talkTime(3900)).toBe('1 h 5 min')
  })

  test('greets by the time of day', () => {
    expect(greeting(new Date(2026, 0, 1, 9))).toBe('Good morning')
    expect(greeting(new Date(2026, 0, 1, 15))).toBe('Good afternoon')
    expect(greeting(new Date(2026, 0, 1, 21))).toBe('Good evening')
  })
})
