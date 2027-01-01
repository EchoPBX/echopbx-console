import { describe, expect, test } from 'bun:test'
import { freeNumber, lineChanges, lineDestination } from '../src/lib/lines'
import type { SIPTrunkItem } from '../src/types'

const line = (id: string, inboundNumber: string) => ({ id, name: id, provider: 'pstn', inboundNumber }) as SIPTrunkItem

describe('which lines a flow answers', () => {
  test('a ticked line is pointed at the flow and an unticked one set free', () => {
    const lines = [line('a', '600'), line('b', '2001'), line('c', '')]
    expect(lineChanges(lines, ['b', 'c'], '600', '600')).toEqual([{ line: lines[0], number: '' }, { line: lines[1], number: '600' }, { line: lines[2], number: '600' }])
  })
  test('the gateway moves a kept line when the number changes', () => {
    expect(lineChanges([line('a', '600')], ['a'], '600', '601')).toEqual([])
    expect(lineChanges([line('a', '600')], [], '600', '601')).toEqual([{ line: line('a', '600'), number: '' }])
  })
  test('a new flow takes nothing from lines that have no destination', () => {
    expect(lineChanges([line('a', '')], [], '', '600')).toEqual([])
  })
  test('a new flow is offered a number nobody has', () => {
    expect(freeNumber([])).toBe('600')
    expect(freeNumber(['600', '601', '2001'])).toBe('602')
  })
  test('a line says where it goes', () => {
    expect(lineDestination(line('a', ''), [])).toBe('No destination yet')
    expect(lineDestination(line('a', '600'), [{ name: 'Sales', number: '600' }])).toBe('Goes to Sales')
    expect(lineDestination(line('a', '2001'), [])).toBe('Rings 2001')
  })
})
