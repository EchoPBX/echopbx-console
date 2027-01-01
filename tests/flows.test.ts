import { describe, expect, test } from 'bun:test'
import { blockProblem, connect, hangsUp, newBlock, nextId, nextVariable, queueOptions, variables, outputs, removeBlock, withBlock, type FlowBlock, type FlowEdge, type QueueRef } from '../src/lib/flows'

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

const QUEUE = '6f1c2a3e-9b7d-4c1a-8e2f-0a1b2c3d4e5f'
const OTHER = '11111111-2222-4333-8444-555555555555'
const queues: QueueRef[] = [{ id: QUEUE, name: 'Support' }, { id: OTHER, name: 'Sales' }]
const queue = (extra: Partial<FlowBlock> = {}) => block('queue', { id: 'q1', queue: QUEUE, priority: 5, after: [], ...extra })

describe('queue blocks', () => {
  test('a queue block is sent to a queue with priority 5 by default', () => {
    expect(newBlock('queue', 'n1', 0, 0, 'Europe/Madrid')).toMatchObject({ queue: '', priority: 5, after: [] })
  })
  test('outputs lists the three fixed exits, then the times ascending', () => {
    const edges: FlowEdge[] = [{ from: 'q1', out: 'nobody', to: 'x' }]
    expect(outputs(queue({ after: [60, 5, 300] }), edges).map(o => o.id)).toEqual(['nobody', 'full', 'unavailable', 'after:5', 'after:60', 'after:300'])
    expect(outputs(queue({ after: [60, 5] }), []).map(o => o.label)).toEqual(['Nobody there', 'Queue full', 'Queue unavailable', 'After 5 seconds', 'After 60 seconds'])
  })
  test('removing a time removes its edge and keeps the others', () => {
    const graph = { nodes: [queue({ after: [5, 60] })], edges: [{ from: 'q1', out: 'after:5', to: 'a' }, { from: 'q1', out: 'after:60', to: 'b' }, { from: 'q1', out: 'nobody', to: 'c' }] }
    const next = withBlock(graph, queue({ after: [5] }))
    expect(next.nodes[0]).toMatchObject({ after: [5] })
    expect(next.edges).toEqual([{ from: 'q1', out: 'after:5', to: 'a' }, { from: 'q1', out: 'nobody', to: 'c' }])
  })
  test('a change that keeps the queue and its edges keeps them all', () => {
    const graph = { nodes: [queue({ after: [5] })], edges: [{ from: 'q1', out: 'after:5', to: 'a' }] }
    expect(withBlock(graph, queue({ after: [5], priority: 2 })).edges).toEqual(graph.edges)
  })
  test('unconnected fixed exits hang callers up; timed events do not', () => {
    expect(hangsUp(queue({ after: [5] }), [{ from: 'q1', out: 'full', to: 'x' }])).toEqual(['nobody', 'unavailable'])
    expect(hangsUp(queue({ after: [5] }), [])).toEqual(['nobody', 'full', 'unavailable'])
  })
  test('blockProblem mirrors the gateway: a queue, priority 1 to 10, up to 10 unique times of 5 to 3600 seconds', () => {
    expect(blockProblem(queue(), [], queues)).toBe('')
    expect(blockProblem(queue({ queue: '' }), [], queues)).toBe('Choose the queue callers are sent to')
    expect(blockProblem(queue({ queue: 'support' }), [], queues)).toBe('Choose the queue callers are sent to')
    expect(blockProblem(queue({ queue: OTHER.replace('5', '9') }), [], queues)).toBe('That queue no longer exists')
    expect(blockProblem(queue({ priority: 0 }), [], queues)).toBe('Priority is 1 to 10')
    expect(blockProblem(queue({ priority: 11 }), [], queues)).toBe('Priority is 1 to 10')
    expect(blockProblem(queue({ after: [4] }), [], queues)).toBe('Timed events are 5 to 3600 seconds')
    expect(blockProblem(queue({ after: [3601] }), [], queues)).toBe('Timed events are 5 to 3600 seconds')
    expect(blockProblem(queue({ after: [5, 5] }), [], queues)).toBe('Each time can be used once')
    expect(blockProblem(queue({ after: Array.from({ length: 11 }, (_, i) => 5 + i) }), [], queues)).toBe('Up to 10 timed events')
    expect(blockProblem(queue({ after: [5, 3600] }), [], queues)).toBe('')
  })
  test('a queue list that is loading or failed never makes a saved queue a problem', () => {
    expect(blockProblem(queue(), [], undefined)).toBe('')
    expect(blockProblem(queue({ queue: QUEUE }), [], undefined)).toBe('')
  })
  test('the queue choice keeps the saved queue while the list is missing, and never picks another', () => {
    expect(queueOptions(QUEUE, undefined)).toEqual([{ value: QUEUE, label: 'Saved queue (list not loaded)' }])
    expect(queueOptions(QUEUE, queues)).toEqual([{ value: QUEUE, label: 'Support' }, { value: OTHER, label: 'Sales' }])
    expect(queueOptions('gone', queues)).toEqual([{ value: 'gone', label: 'Saved queue (not in the list)' }, { value: QUEUE, label: 'Support' }, { value: OTHER, label: 'Sales' }])
    expect(queueOptions('', queues)[0]).toEqual({ value: QUEUE, label: 'Support' })
  })
})
