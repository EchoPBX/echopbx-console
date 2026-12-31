import { describe, expect, test } from 'bun:test'
import { blockProblem, connect, newBlock, nextId, nextVariable, variables, outputs, removeBlock, type FlowBlock, type FlowEdge } from '../src/lib/flows'

const block = (type: FlowBlock['type'], extra: Partial<FlowBlock> = {}): FlowBlock => ({ ...newBlock(type, 'n1', 0, 0, 'Europe/Madrid'), ...extra })

describe('call flow blocks', () => {
  test('an exit leads to one block, so a new connection replaces the old one', () => {
    const edges: FlowEdge[] = [{ from: 'a', out: 'open', to: 'b' }, { from: 'a', out: 'closed', to: 'c' }]
    expect(connect(edges, 'a', 'open', 'd')).toEqual([{ from: 'a', out: 'closed', to: 'c' }, { from: 'a', out: 'open', to: 'd' }])
  })
  test('nothing connects into the start', () => expect(connect([], 'a', 'next', 'start')).toEqual([]))
  test('removing a block removes its connections', () => {
    const edges: FlowEdge[] = [{ from: 'start', out: 'next', to: 'n1' }, { from: 'n1', out: 'noanswer', to: 'n2' }, { from: 'n2', out: 'next', to: 'n3' }]
    expect(removeBlock([block('ring')], edges, 'n1')).toEqual({ blocks: [], edges: [edges[2]] })
  })
  test('the start stays', () => expect(removeBlock([block('start', { id: 'start' })], [], 'start').blocks).toHaveLength(1))
  test('ids are never reused while in use', () => expect(nextId([block('ring', { id: 'n3' }), block('play', { id: 'n1' })])).toBe('n4'))
  test('a menu offers the keys in use, two more, and no key', () => {
    expect(outputs(block('menu'), []).map(o => o.id)).toEqual(['1', '2', 'none'])
    expect(outputs(block('menu'), [{ from: 'n1', out: '2', to: 'x' }]).map(o => o.id)).toEqual(['1', '2', '3', 'none'])
  })
  test('the new blocks have their exits', () => {
    expect(outputs(block('ask'), []).map(o => o.id)).toEqual(['ok', 'failed'])
    expect(outputs(block('call'), []).map(o => o.id)).toEqual(['noanswer'])
    expect(outputs(block('repeat'), []).map(o => o.id)).toEqual(['again', 'done'])
    expect(outputs(block('if'), []).map(o => o.id)).toEqual(['yes', 'no'])
  })
  test('the new blocks say what they need', () => {
    expect(blockProblem(block('ask'))).toBe('')
    expect(blockProblem(block('ask', { invalidSound: 'two words' }))).toBe('A sound name has no spaces')
    expect(blockProblem(block('ask', { digits: 0 }))).toBe('Ask for 1 to 20 digits')
    expect(blockProblem(block('call'))).toBe('Choose a line')
    expect(blockProblem(block('call', { line: 'x', number: '8000', callerId: '+346{digits}' }))).toBe('')
    expect(blockProblem(block('call', { line: 'x', number: '8000', callerId: 'me' }))).toBe('Caller ID is digits, + and {variables}')
    expect(blockProblem(block('if'))).toBe('Choose a variable')
    expect(blockProblem(block('repeat', { tries: 0 }))).toBe('Repeat 1 to 20 times')
  })
  test('every ask block gets its own variable', () => {
    const blocks = [block('ask', { id: 'n1' }), block('ask', { id: 'n2', variable: 'digits2' })]
    expect(variables(blocks)).toEqual(['digits', 'digits2'])
    expect(nextVariable(blocks)).toBe('digits3')
  })
  test('a variable is used only if some block saves it', () => {
    const call = block('call', { line: 'x', number: '8000', callerId: '+34{prefix}{last4}' })
    expect(blockProblem(call, ['prefix', 'last4'])).toBe('')
    expect(blockProblem(call, ['prefix'])).toBe('No block saves {last4}')
    expect(blockProblem(block('if', { check: 'variable', variable: 'pin', value: '1' }), [])).toBe('No block saves {pin}')
    expect(blockProblem(block('ask', { variable: 'caller' }))).toBe('Name the variable: a-z, 0-9 or _')
  })
  test('says what a block still needs', () => {
    expect(blockProblem(block('ring'))).toBe('Choose who to ring')
    expect(blockProblem(block('ring', { extensions: ['2001'] }))).toBe('')
    expect(blockProblem(block('play'))).toBe('Name the sound to play')
    expect(blockProblem(block('play', { sound: 'two words' }))).toBe('A sound name has no spaces')
    expect(blockProblem(block('hours', { days: [] }))).toBe('Choose the open days')
    expect(blockProblem(block('menu'))).toBe('')
  })
})
