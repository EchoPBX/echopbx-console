import { describe, expect, test } from 'bun:test'
import { queueProblem, queueSettingsOf, keepCandidates, allowedInSave, saveNotice, type QueueSettings } from '../src/lib/queues'
import { navSections, routeCrumbs } from '../src/lib/navigation'

const valid: QueueSettings = { name: 'Support', number: '600', strategy: 'ringall', ringSeconds: 20, retrySeconds: 5, wrapupSeconds: 10, maxCallers: 0, autopauseAfter: 0, music: 'default' }
const only = (changes: Partial<QueueSettings>) => queueProblem({ ...valid, ...changes })

describe('queue settings', () => {
  test('the defaults the gateway uses are valid', () => expect(queueProblem(valid)).toBe(''))

  test('the name is 1 to 80 characters once trimmed', () => {
    expect(only({ name: '   ' })).not.toBe('')
    expect(only({ name: 'x'.repeat(81) })).not.toBe('')
    expect(only({ name: 'x'.repeat(80) })).toBe('')
    expect(only({ name: '  Sales  ' })).toBe('')
  })

  test('the number is 2 to 12 digits', () => {
    expect(only({ number: '6' })).not.toBe('')
    expect(only({ number: '60a' })).not.toBe('')
    expect(only({ number: '12' })).toBe('')
    expect(only({ number: '1234567890123' })).not.toBe('')
  })

  test('the strategy is one of the four the gateway knows', () => {
    for (const strategy of ['ringall', 'longestidle', 'roundrobin', 'inorder']) expect(only({ strategy })).toBe('')
    expect(only({ strategy: 'random' })).not.toBe('')
  })

  test('the timers and limits stay in the gateway ranges', () => {
    expect(only({ ringSeconds: 4 })).not.toBe('')
    expect(only({ ringSeconds: 121 })).not.toBe('')
    expect(only({ ringSeconds: 120 })).toBe('')
    expect(only({ retrySeconds: 0 })).toBe('')
    expect(only({ retrySeconds: 61 })).not.toBe('')
    expect(only({ wrapupSeconds: 601 })).not.toBe('')
    expect(only({ wrapupSeconds: 600 })).toBe('')
    expect(only({ maxCallers: 1001 })).not.toBe('')
    expect(only({ maxCallers: 1000 })).toBe('')
    expect(only({ autopauseAfter: 21 })).not.toBe('')
    expect(only({ autopauseAfter: 20 })).toBe('')
  })

  test('a value that is not a whole number is refused, including NaN from an empty field', () => {
    expect(only({ ringSeconds: Number.NaN })).not.toBe('')
    expect(only({ retrySeconds: 2.5 })).not.toBe('')
  })

  test('music is letters, digits, underscore or dash, up to 40', () => {
    expect(only({ music: 'hold-music_1' })).toBe('')
    expect(only({ music: 'has space' })).not.toBe('')
    expect(only({ music: '' })).not.toBe('')
    expect(only({ music: 'a'.repeat(41) })).not.toBe('')
  })
})

describe('reading a queue into settings', () => {
  test('takes only the settings, never the members or the live state', () => {
    const queue = { ...valid, id: 'q1', allowedExtensionIds: ['e1'], members: [], live: true }
    expect(queueSettingsOf(queue as never)).toEqual(valid)
  })
})

describe('extensions sent when saving', () => {
  const candidates = [{ extensionId: 'e1', extension: '2001', name: 'Ada' }, { extensionId: 'e2', extension: '2002', name: 'Ben' }]

  test('keeps only IDs that are candidates, in the order given', () => {
    expect(keepCandidates(['e2', 'gone', 'e1'], candidates)).toEqual(['e2', 'e1'])
  })

  test('an empty choice stays empty, which removes everyone', () => {
    expect(keepCandidates([], candidates)).toEqual([])
  })
})

describe('queues in the navigation', () => {
  const everything = () => true
  const phoneSystem = (can: (permission: string) => boolean) => navSections('/', can).find(section => section.label === 'Phone system')

  test('Queues sits under Phone system for people who manage queues', () => {
    expect(phoneSystem(permission => permission === 'queues.manage')?.items).toEqual([{ title: 'Queues', url: '/queues' }])
  })

  test('Queues is hidden without queues.manage', () => {
    expect(phoneSystem(() => false)).toBeUndefined()
    expect(phoneSystem(permission => permission === 'dialplans.manage')?.items.map(item => item.title)).toEqual(['Call flows'])
  })

  test('Queues comes after Call flows when both are allowed', () => {
    expect(phoneSystem(everything)?.items.map(item => item.title)).toEqual(['Extensions', 'Outside lines', 'Tenant links', 'Call flows', 'Queues'])
  })
})

describe('queue breadcrumbs', () => {
  test('the list is one crumb under the tenant', () => {
    expect(routeCrumbs('/queues', 'Acme')).toEqual([{ label: 'Acme', to: '/' }, { label: 'Queues' }])
  })

  test('a queue is a child of the list', () => {
    expect(routeCrumbs('/queues/abc', 'Acme')).toEqual([{ label: 'Acme', to: '/' }, { label: 'Queues', to: '/queues' }, { label: 'Queue' }])
  })

  test('a new queue is a child of the list too', () => {
    expect(routeCrumbs('/queues/new', 'Acme').at(-1)).toEqual({ label: 'Queue' })
  })
})

describe('allowed extensions in a save', () => {
  const candidates = [{ extensionId: 'e1', extension: '2001', name: 'Ada' }, { extensionId: 'e2', extension: '2002', name: 'Ben' }]

  test('omitted while the candidates are not loaded, so the stored list is kept', () => {
    expect(allowedInSave(['e1'], [], undefined)).toBeUndefined()
    expect(allowedInSave(['e1'], ['e2'], undefined)).toBeUndefined()
  })

  test('omitted when the selection is unchanged, in any order', () => {
    expect(allowedInSave(['e1', 'e2'], ['e1', 'e2'], candidates)).toBeUndefined()
    expect(allowedInSave(['e1', 'e2'], ['e2', 'e1'], candidates)).toBeUndefined()
  })

  test('sent when changed, with only candidate IDs; an empty choice sends an empty list', () => {
    expect(allowedInSave(['e1'], ['e1', 'e2', 'gone'], candidates)).toEqual(['e1', 'e2'])
    expect(allowedInSave(['e1'], [], candidates)).toEqual([])
  })
})

describe('the answer to a save', () => {
  test('a live queue is a plain success', () => {
    expect(saveNotice({ live: true })).toEqual({ tone: 'success', text: 'Queue saved.' })
  })

  test('a queue saved but not running says why, as a warning', () => {
    expect(saveNotice({ live: false, problem: 'Asterisk was not updated' })).toEqual({ tone: 'warning', text: 'Asterisk was not updated' })
    expect(saveNotice({ live: false })).toEqual({ tone: 'warning', text: 'Saved but not running: switch tenant contexts on in the gateway.' })
  })
})
