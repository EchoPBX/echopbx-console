// Shapes and rules for call queues. The gateway checks the same ranges; these stop a bad value before it is sent.

export const strategies = [
  { value: 'ringall', label: 'All at once' },
  { value: 'longestidle', label: 'Longest idle' },
  { value: 'roundrobin', label: 'Round robin' },
  { value: 'inorder', label: 'In order' },
] as const

/** The settings a queue is saved with. */
export type QueueSettings = {
  name: string
  number: string
  strategy: string
  ringSeconds: number
  retrySeconds: number
  wrapupSeconds: number
  maxCallers: number
  autopauseAfter: number
  music: string
}

export type QueueMember = {
  extensionId: string
  extension: string
  name: string
  joined: boolean
  paused: boolean
  reachable: boolean
}

/** One queue as GET /v1/queues returns it. */
export type QueueItem = QueueSettings & {
  id: string
  allowedExtensionIds: string[]
  members: QueueMember[]
  live: boolean
  problem?: string
}

/** An enabled extension that may be allowed on a queue, from GET /v1/queues/candidates. */
export type QueueCandidate = { extensionId: string; extension: string; name: string }

const inRange = (value: number, low: number, high: number) => Number.isInteger(value) && value >= low && value <= high

/** The first thing wrong with the settings, in words for the form, or '' when they are valid. */
export function queueProblem(queue: QueueSettings): string {
  const name = queue.name.trim()
  if (name.length < 1 || name.length > 80) return 'Name the queue: 1 to 80 characters'
  if (!/^\d{2,12}$/.test(queue.number)) return 'Give the queue a number of 2 to 12 digits'
  if (!strategies.some(strategy => strategy.value === queue.strategy)) return 'Choose a ring strategy'
  if (!inRange(queue.ringSeconds, 5, 120)) return 'Ring for 5 to 120 seconds'
  if (!inRange(queue.retrySeconds, 0, 60)) return 'Pause 0 to 60 seconds between tries'
  if (!inRange(queue.wrapupSeconds, 0, 600)) return 'Wrap-up time is 0 to 600 seconds'
  if (!inRange(queue.maxCallers, 0, 1000)) return 'Maximum callers is 0 to 1000, where 0 means no limit'
  if (!inRange(queue.autopauseAfter, 0, 20)) return 'Auto-pause after 0 to 20 missed calls, where 0 means never'
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(queue.music)) return 'Music: up to 40 letters, digits, _ or -'
  return ''
}

/** The settings part of a queue, as sent back on save. */
export function queueSettingsOf(queue: QueueSettings): QueueSettings {
  return {
    name: queue.name,
    number: queue.number,
    strategy: queue.strategy,
    ringSeconds: queue.ringSeconds,
    retrySeconds: queue.retrySeconds,
    wrapupSeconds: queue.wrapupSeconds,
    maxCallers: queue.maxCallers,
    autopauseAfter: queue.autopauseAfter,
    music: queue.music,
  }
}

/** Only the IDs the gateway accepts: a disabled extension is refused with 400, so it is dropped. */
export function keepCandidates(allowed: string[], candidates: QueueCandidate[]): string[] {
  return allowed.filter(id => candidates.some(candidate => candidate.extensionId === id))
}

const sameIDs = (left: string[], right: string[]) => left.length === right.length && left.every(id => right.includes(id))

/**
 * The allowed choice of a queue form: what is ticked, and the list it started from. A save compares the two,
 * never the queue as it is now, which is read again while the form is open.
 */
export const allowedChoice = (stored: string[]) => ({ from: stored, chosen: stored })

/**
 * The allowed list to send on save, or undefined to leave it out so the gateway keeps the stored list.
 * Left out until the candidates have loaded (otherwise every ID would look invalid) and when the choice did not change.
 */
export function allowedInSave(initial: string[], current: string[], candidates: QueueCandidate[] | undefined): string[] | undefined {
  if (candidates === undefined || sameIDs(initial, current)) return undefined
  return keepCandidates(current, candidates)
}

/** What the page tells the user after a save: a success, or a warning when Asterisk is not running the queue. */
export function saveNotice(saved: { live: boolean; problem?: string }): { tone: 'success' | 'warning'; text: string } {
  if (saved.live) return { tone: 'success', text: 'Queue saved.' }
  return { tone: 'warning', text: saved.problem || 'Saved but not running: switch tenant contexts on in the gateway.' }
}

/** One of the signed-in person's extensions in a queue, as GET /v1/me/queues returns it. */
export type MyQueue = {
  queueId: string
  name: string
  extensionId: string
  extension: string
  joined: boolean
  paused: boolean
  reachable: boolean
}

export type MyQueueAction = 'join' | 'leave' | 'pause' | 'resume'

/** The rows that may be shown or acted on. After a failed fetch nothing is known, so nothing is shown. */
export function knownMyQueues(query: { data: MyQueue[] | undefined; isError: boolean }): MyQueue[] {
  return query.isError ? [] : query.data ?? []
}

/** Pausing needs the extension to be joined first. */
export const canPause = (row: MyQueue) => row.joined

/** Shown under a joined row whose phone the gateway cannot ring. */
export function myQueueNote(row: MyQueue): string {
  return row.joined && !row.reachable ? 'Joined, but your phone is not connected: you will not be rung.' : ''
}

/**
 * The PUT for one change to a row. The gateway wants both flags every time, so the one not being changed
 * is kept as the row has it. Joining from the desk always unpauses. Pausing is only meaningful while joined.
 */
export function myQueueChange(row: MyQueue, action: MyQueueAction): { path: string; body: { joined: boolean; paused: boolean } } {
  const path = `/v1/me/queues/${encodeURIComponent(row.queueId)}/extensions/${encodeURIComponent(row.extensionId)}`
  switch (action) {
    case 'join': return { path, body: { joined: true, paused: false } }
    case 'leave': return { path, body: { joined: false, paused: row.paused } }
    case 'pause': return { path, body: { joined: true, paused: true } }
    case 'resume': return { path, body: { joined: true, paused: false } }
  }
}

/** The server's words for a failed request, or the fallback when it sent none or an HTML error page. */
export function problemText(body: string, fallback: string): string {
  const text = body.trim()
  return text === '' || text.startsWith('<!') ? fallback : text
}
