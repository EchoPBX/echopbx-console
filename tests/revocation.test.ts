import { describe, expect, test } from 'bun:test'
import { losesPhonePermission, roleChangeNeedsConfirmation } from '../src/lib/revocation'

describe('losesPhonePermission', () => {
  const both = ['calls.register_extension', 'calls.make_call']
  test('losing registration', () => expect(losesPhonePermission(both, ['calls.make_call'])).toBe(true))
  test('losing calling', () => expect(losesPhonePermission(both, ['calls.register_extension'])).toBe(true))
  test('keeping both', () => expect(losesPhonePermission(both, [...both, 'users.manage'])).toBe(false))
  test('losing something else', () => expect(losesPhonePermission([...both, 'calls.history.view'], both)).toBe(false))
  test('never had them', () => expect(losesPhonePermission([], [])).toBe(false))
})

describe('roleChangeNeedsConfirmation', () => {
  test('a member with extensions moving to a role that may lack phone rights', () => expect(roleChangeNeedsConfirmation('viewer', 1)).toBe(true))
  test('owner and admin always keep phone rights', () => {
    expect(roleChangeNeedsConfirmation('owner', 1)).toBe(false)
    expect(roleChangeNeedsConfirmation('Admin', 2)).toBe(false)
  })
  test('a member without extensions loses nothing', () => expect(roleChangeNeedsConfirmation('viewer', 0)).toBe(false))
})
