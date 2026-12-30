import { describe, expect, test } from 'bun:test'
import { hasSoftphone } from '../src/lib/extensions'

describe('hasSoftphone', () => {
  test('skips extensions whose softphone is off', () => expect(hasSoftphone({ softphoneEnabled: false })).toBe(false))
  test('keeps extensions whose softphone is on', () => expect(hasSoftphone({ softphoneEnabled: true })).toBe(true))
  test('treats a missing flag as on, for responses from before the flag existed', () => expect(hasSoftphone({})).toBe(true))
})
