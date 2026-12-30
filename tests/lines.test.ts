import { describe, expect, test } from 'bun:test'
import { isLine, ringableRoutes } from '../src/lib/lines'
import type { DialplanGraph, DialplanRoute } from '../src/types'

const route = (extension: string, extra: Partial<DialplanRoute> = {}): DialplanRoute =>
  ({ context: 'echopbx-internal', extension, name: extension, managed: true, readOnly: false, steps: [], ...extra })
const graph = (routes: DialplanRoute[], other: DialplanRoute[] = []): DialplanGraph => ({
  phoneContext: 'echopbx-internal', asterisk: 'connected',
  contexts: [{ name: 'echopbx-other', phone: false, routes: other }, { name: 'echopbx-internal', phone: true, routes }],
})

describe('ringableRoutes', () => {
  test('offers numbers of the phone context only', () => expect(ringableRoutes(graph([route('2001')], [route('3001')])).map(r => r.extension)).toEqual(['2001']))
  test('skips patterns, read-only routes and routes that jump elsewhere', () => {
    const routes = [route('_9X.'), route('s'), route('2002', { readOnly: true }), route('2003', { steps: [{ kind: 'goto' }] }), route('2004', { steps: [{ kind: 'dial' }] })]
    expect(ringableRoutes(graph(routes)).map(r => r.extension)).toEqual(['2004'])
  })
  test('sorts by number', () => expect(ringableRoutes(graph([route('200'), route('30'), route('100')])).map(r => r.extension)).toEqual(['30', '100', '200']))
  test('is empty without a phone context', () => expect(ringableRoutes({ phoneContext: '', asterisk: 'connected', contexts: [] })).toEqual([]))
})

describe('isLine', () => {
  test('is true for a GXW4108 line only', () => {
    expect(isLine({ provider: 'gxw4108' })).toBe(true)
    expect(isLine({ provider: 'twilio' })).toBe(false)
  })
})
