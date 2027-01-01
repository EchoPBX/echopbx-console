/** A call flow as the gateway stores it: blocks, and one connection per exit. */
export type BlockType = 'start' | 'ring' | 'menu' | 'ask' | 'call' | 'hours' | 'if' | 'repeat' | 'play' | 'hangup' | 'queue' | 'back' | 'leave'
export type FlowBlock = {
  id: string
  type: BlockType
  x: number
  y: number
  extensions?: string[]
  seconds?: number
  sound?: string
  from?: string
  to?: string
  days?: string[]
  timezone?: string
  digits?: number
  tries?: number
  invalidSound?: string
  variable?: string
  check?: 'variable' | 'caller'
  operator?: 'is' | 'starts'
  value?: string
  line?: string
  number?: string
  callerId?: string
  /** A queue block: the queue's id, its priority (1 to 10) and the seconds of waiting at which its events run. */
  queue?: string
  priority?: number
  after?: number[]
}
export type FlowEdge = { from: string; out: string; to: string }
export type FlowGraph = { nodes: FlowBlock[]; edges: FlowEdge[] }
export type CallFlow = { id: string; name: string; number: string; graph: FlowGraph; live: boolean; problem?: string }
/** A queue as the flow editor needs it. The list itself may be missing while it loads or after it fails. */
export type QueueRef = { id: string; name: string }

export const blockLabels: Record<BlockType, string> = { start: 'Call comes in', ring: 'Ring people', menu: 'Keypad menu', ask: 'Ask for digits', call: 'Call outside', if: 'Check something', repeat: 'Repeat', hours: 'Opening hours', play: 'Play a message', hangup: 'Hang up', queue: 'Send to queue', back: 'Back to waiting', leave: 'Leave queue' }
export const addable: BlockType[] = ['ring', 'menu', 'ask', 'call', 'play', 'hours', 'if', 'repeat', 'queue', 'back', 'leave', 'hangup']
export const weekdays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']

/** The exits a queue block has whatever its events: nobody there, queue full, queue unavailable. */
export const queueExits = ['nobody', 'full', 'unavailable'] as const
const queueExitLabels: Record<string, string> = { nobody: 'Nobody there', full: 'Queue full', unavailable: 'Queue unavailable' }
const afterPrefix = 'after:'
const maxAfter = 10
const queueIDPattern = /^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/

export function newBlock(type: BlockType, id: string, x: number, y: number, timezone: string): FlowBlock {
  const block = { id, type, x, y }
  if (type === 'ring') return { ...block, extensions: [], seconds: 25 }
  if (type === 'ask') return { ...block, variable: 'digits', sound: '', invalidSound: '', digits: 4, tries: 3, seconds: 8 }
  if (type === 'call') return { ...block, line: '', number: '', callerId: '', seconds: 60 }
  if (type === 'repeat') return { ...block, tries: 3 }
  if (type === 'if') return { ...block, check: 'variable', variable: '', operator: 'is', value: '' }
  if (type === 'menu') return { ...block, sound: '', seconds: 5 }
  if (type === 'hours') return { ...block, from: '09:00', to: '18:00', days: weekdays.slice(0, 5), timezone }
  if (type === 'play') return { ...block, sound: '' }
  if (type === 'queue') return { ...block, queue: '', priority: 5, after: [] }
  return block
}

export const nextId = (blocks: FlowBlock[]) => `n${Math.max(0, ...blocks.map(block => Number(/^n(\d+)$/.exec(block.id)?.[1] ?? 0))) + 1}`

const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']

/** The variable an ask block saves to; flows saved before they had names use "digits". */
export const variableName = (block: FlowBlock) => block.variable || 'digits'
export const variables = (blocks: FlowBlock[]) => [...new Set(blocks.filter(block => block.type === 'ask').map(variableName))]
export function nextVariable(blocks: FlowBlock[]) {
  const used = variables(blocks)
  let name = 'digits'
  for (let i = 2; used.includes(name); i++) name = `digits${i}`
  return name
}

/** The exits of a block. A menu shows the keys in use and two free ones. A queue shows its three fixed exits, then its times in order. */
export function outputs(block: FlowBlock, edges: FlowEdge[]): { id: string; label: string }[] {
  if (block.type === 'start') return [{ id: 'next', label: 'Then' }]
  if (block.type === 'ring') return [{ id: 'noanswer', label: 'Nobody answers' }]
  if (block.type === 'play') return [{ id: 'next', label: 'Then' }]
  if (block.type === 'leave') return [{ id: 'next', label: 'Then' }]
  if (block.type === 'queue') return [
    ...queueExits.map(id => ({ id, label: queueExitLabels[id] })),
    ...[...(block.after ?? [])].sort((a, b) => a - b).map(seconds => ({ id: `${afterPrefix}${seconds}`, label: `After ${seconds} seconds` })),
  ]
  if (block.type === 'hours') return [{ id: 'open', label: 'Open' }, { id: 'closed', label: 'Closed' }]
  if (block.type === 'ask') return [{ id: 'ok', label: 'Got the digits' }, { id: 'failed', label: 'Gave up' }]
  if (block.type === 'call') return [{ id: 'noanswer', label: 'Not connected' }]
  if (block.type === 'repeat') return [{ id: 'again', label: 'Go again' }, { id: 'done', label: 'Done' }]
  if (block.type === 'if') return [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }]
  if (block.type === 'menu') {
    const used = new Set(edges.filter(edge => edge.from === block.id).map(edge => edge.out))
    const free = keys.filter(key => !used.has(key)).slice(0, 2)
    return [...keys.filter(key => used.has(key) || free.includes(key)).map(key => ({ id: key, label: `Press ${key}` })), { id: 'none', label: 'No key' }]
  }
  return []
}

/** The fixed queue exits with no connection. Outside an event branch, a caller who reaches one of them is hung up. */
export function hangsUp(block: FlowBlock, edges: FlowEdge[]): string[] {
  if (block.type !== 'queue') return []
  return queueExits.filter(exit => !edges.some(edge => edge.from === block.id && edge.out === exit))
}

export function connect(edges: FlowEdge[], from: string, out: string, to: string): FlowEdge[] {
  if (to === 'start') return edges
  return [...edges.filter(edge => !(edge.from === from && edge.out === out)), { from, out, to }]
}

/**
 * Replaces one block. A queue's timed events that are no longer in its list lose their connection; nothing else is touched,
 * so a change made while the queue list is missing keeps the queue and its connections.
 */
export function withBlock(graph: FlowGraph, next: FlowBlock): FlowGraph {
  const times = new Set((next.after ?? []).map(seconds => `${afterPrefix}${seconds}`))
  const edges = graph.edges.filter(edge => !(edge.from === next.id && edge.out.startsWith(afterPrefix) && !times.has(edge.out)))
  return { nodes: graph.nodes.map(block => block.id === next.id ? next : block), edges }
}

/** The choices for a block's queue. The saved queue is always one of them, so an unloaded or failed list never changes it. */
export function queueOptions(saved: string, queues: QueueRef[] | undefined): { value: string; label: string }[] {
  if (queues === undefined) return saved ? [{ value: saved, label: 'Saved queue (list not loaded)' }] : []
  const options = queues.map(queue => ({ value: queue.id, label: queue.name }))
  if (saved && !queues.some(queue => queue.id === saved)) return [{ value: saved, label: 'Saved queue (not in the list)' }, ...options]
  return options
}

export function removeBlock(blocks: FlowBlock[], edges: FlowEdge[], id: string): { blocks: FlowBlock[]; edges: FlowEdge[] } {
  if (id === 'start') return { blocks, edges }
  return { blocks: blocks.filter(block => block.id !== id), edges: edges.filter(edge => edge.from !== id && edge.to !== id) }
}

const soundName = /^[A-Za-z0-9][A-Za-z0-9_./-]{0,63}$/

/**
 * What a block still needs before the flow can be saved, or nothing. saved lists the variables some block saves.
 * queues lists the queue IDs; while it is undefined (loading or failed) a queue is not checked against it.
 */
export function blockProblem(block: FlowBlock, saved?: string[], queues?: QueueRef[]): string {
  const seconds = block.seconds ?? 0
  if (block.type === 'ring') return !block.extensions?.length ? 'Choose who to ring' : seconds < 5 || seconds > 120 ? 'Ring for 5 to 120 seconds' : ''
  if (block.type === 'queue') {
    if (!queueIDPattern.test(block.queue ?? '')) return 'Choose the queue callers are sent to'
    if (queues && !queues.some(queue => queue.id === block.queue)) return 'That queue no longer exists'
    const priority = block.priority ?? 0
    if (!Number.isInteger(priority) || priority < 1 || priority > 10) return 'Priority is 1 to 10'
    const times = block.after ?? []
    if (times.length > maxAfter) return 'Up to 10 timed events'
    if (times.some(time => !Number.isInteger(time) || time < 5 || time > 3600)) return 'Timed events are 5 to 3600 seconds'
    if (new Set(times).size !== times.length) return 'Each time can be used once'
    return ''
  }
  const tries = block.tries ?? 0
  if (block.type === 'ask') {
    const name = variableName(block)
    if (!/^[a-z][a-z0-9_]{0,19}$/.test(name) || name === 'caller') return 'Name the variable: a-z, 0-9 or _'
    const digits = block.digits ?? 0
    if (digits < 1 || digits > 20) return 'Ask for 1 to 20 digits'
    if (tries < 1 || tries > 10) return 'Allow 1 to 10 tries'
    if (seconds < 1 || seconds > 30) return 'Wait 1 to 30 seconds'
    return [block.sound, block.invalidSound].some(sound => sound && !soundName.test(sound)) ? 'A sound name has no spaces' : ''
  }
  if (block.type === 'call') {
    if (!block.line) return 'Choose a line'
    if (!/^\+?[0-9]{1,20}$/.test(block.number ?? '')) return 'Enter the number to call'
    if (!/^\+?[0-9]{0,20}(\{[a-z][a-z0-9_]{0,19}\}[0-9]{0,20}){0,4}$/.test(block.callerId ?? '')) return 'Caller ID is digits, + and {variables}'
    const unknown = [...(block.callerId ?? '').matchAll(/\{([a-z0-9_]+)\}/g)].find(match => saved && !saved.includes(match[1]))
    if (unknown) return `No block saves {${unknown[1]}}`
    return seconds < 5 || seconds > 120 ? 'Ring for 5 to 120 seconds' : ''
  }
  if (block.type === 'repeat') return tries < 1 || tries > 20 ? 'Repeat 1 to 20 times' : ''
  if (block.type === 'if' && block.check === 'variable') {
    if (!block.variable) return 'Choose a variable'
    if (saved && !saved.includes(block.variable)) return `No block saves {${block.variable}}`
  }
  if (block.type === 'if') return /^\+?[0-9]{1,20}$/.test(block.value ?? '') ? '' : 'Enter what to compare with'
  if (block.type === 'play' && !block.sound) return 'Name the sound to play'
  if ((block.type === 'play' || block.type === 'menu') && block.sound && !soundName.test(block.sound)) return 'A sound name has no spaces'
  if (block.type === 'menu' && (seconds < 1 || seconds > 30)) return 'Wait 1 to 30 seconds'
  if (block.type === 'hours') return !block.from || !block.to ? 'Set both times' : !block.days?.length ? 'Choose the open days' : !block.timezone ? 'Set the time zone' : ''
  return ''
}
