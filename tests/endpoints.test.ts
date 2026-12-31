import { describe, expect, test } from 'bun:test'
import { asteriskEndpoint } from '../src/lib/endpoints'

describe('asteriskEndpoint', () => {
  test('tenant 1 keeps the short endpoint name', () => expect(asteriskEndpoint('1001', 1)).toBe('echopbx_1001'))
  test('other tenants carry a zero-padded tenant number', () => {
    expect(asteriskEndpoint('1001', 2)).toBe('echopbx_t002_1001')
    expect(asteriskEndpoint('200', 15)).toBe('echopbx_t015_200')
    expect(asteriskEndpoint('200', 999)).toBe('echopbx_t999_200')
  })
})
