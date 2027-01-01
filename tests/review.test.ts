import { describe, expect, test } from 'bun:test'
import { currentStatuses, noFailuresNote, statusMaxAge } from '../src/lib/lines'
import { permissionGroups } from '../src/lib/permissions'
import { allowedChoice, allowedInSave } from '../src/lib/queues'
import type { LineStatus } from '../src/types'

// Copied from AvailablePermissions in echopbx-gateway, internal/extensions/repository.go.
const gatewayPermissions = ['calls.register_extension', 'calls.make_call', 'calls.history.view', 'users.manage', 'extensions.manage', 'dialplans.manage', 'trunks.manage', 'system.roles.manage', 'queues.manage']

describe('role permissions', () => {
  test('every gateway permission has a label, once', () => {
    const items = permissionGroups.flatMap(group => group.items)
    expect(items.map(item => item.key).sort()).toEqual([...gatewayPermissions].sort())
    for (const item of items) {
      expect(item.label).not.toBe('')
      expect(item.help).not.toBe('')
    }
  })
})

const status = (registration: LineStatus['registration']): LineStatus => ({ registration, failures: [] })

describe('failed attempts with nothing to list', () => {
  test('says none were recorded only when the gateway could ask', () => {
    expect(noFailuresNote(status('registered'))).toBe('None recorded since the gateway last started.')
    expect(noFailuresNote(status('unregistered'))).toBe('None recorded since the gateway last started.')
    expect(noFailuresNote(status('unknown'))).toBe('Not available.')
    expect(noFailuresNote(undefined)).toBe('Not available.')
  })
})

describe('an old line status', () => {
  const data = { l1: status('registered') }
  const now = 1_000_000
  const query = { data, isError: false, isPaused: false, dataUpdatedAt: now - 1000 }

  test('is shown while it is fresh', () => expect(currentStatuses(query, now)).toBe(data))
  test('is not shown once asking fails', () => expect(currentStatuses({ ...query, isError: true }, now)).toBeUndefined())
  test('is not shown while asking is paused, as when the browser is offline', () => expect(currentStatuses({ ...query, isPaused: true }, now)).toBeUndefined())
  test('is not shown once it is old', () => {
    expect(currentStatuses({ ...query, dataUpdatedAt: now - statusMaxAge }, now)).toBe(data)
    expect(currentStatuses({ ...query, dataUpdatedAt: now - statusMaxAge - 1 }, now)).toBeUndefined()
  })
})

describe('the allowed list of a queue form', () => {
  const candidates = ['a', 'b', 'c'].map(id => ({ extensionId: id, extension: id, name: id }))

  // Another admin adds b while this form, started from [a], is renaming the queue.
  test('is left out when unchanged since the form started, whatever the queue holds now', () => {
    const form = allowedChoice(['a'])
    expect(allowedInSave(form.from, form.chosen, candidates)).toBeUndefined()
  })
  test('is sent when the choice changed', () => {
    const form = allowedChoice(['a'])
    expect(allowedInSave(form.from, [...form.chosen, 'c'], candidates)).toEqual(['a', 'c'])
  })
  test('starts over from what a save stored', () => {
    const saved = allowedChoice(['a', 'b'])
    expect(allowedInSave(saved.from, saved.chosen, candidates)).toBeUndefined()
    expect(allowedInSave(saved.from, ['a'], candidates)).toEqual(['a'])
  })
})
