import { describe, expect, test } from 'bun:test'
import { endpointID, newStep, stepDetail } from '../src/components/dialplan/model'
import type { ExtensionItem } from '../src/types'

const extensions = [
  { id: 'e1', number: '1001', name: 'Front desk' },
  { id: 'e2', number: '200', name: 'Sales' },
] as ExtensionItem[]

describe('dialplan dial targets', () => {
  test('tenant 1 keeps the short endpoint name', () => {
    expect(endpointID('1001', 1)).toBe('echopbx_1001')
    expect(newStep('dial', 'internal', extensions, 1)).toMatchObject({ kind: 'dial', endpointId: 'echopbx_1001' })
  })

  test('other tenants use the zero-padded tenant number', () => {
    expect(endpointID('1001', 2)).toBe('echopbx_t002_1001')
    expect(endpointID('200', 15)).toBe('echopbx_t015_200')
    expect(newStep('dial', 'internal', extensions, 15)).toMatchObject({ endpointId: 'echopbx_t015_1001' })
  })

  test('a step built for a tenant is shown with its extension name', () => {
    const step = newStep('dial', 'internal', extensions, 15)
    expect(stepDetail(step, extensions, 15)).toBe('Front desk · 1001')
  })

  test('an endpoint from another tenant is not matched to this tenant', () => {
    expect(stepDetail({ kind: 'dial', endpointId: 'echopbx_1001', timeout: 30 }, extensions, 15)).toBe('echopbx_1001')
  })
})
