import { describe, expect, test } from 'bun:test'
import { freePorts, isLine, ringableRoutes } from '../src/lib/lines'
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
  test('is true for a PSTN gateway line only', () => {
    expect(isLine({ provider: 'pstn' })).toBe(true)
    expect(isLine({ provider: 'twilio' })).toBe(false)
  })
})

describe('gateway ports', () => {
  test('go up to the count of the gateway', () => expect(freePorts([], 'g1', 4)).toEqual([1, 2, 3, 4]))
  const lines = [{ gatewayId: 'g1', port: 1 }, { gatewayId: 'g1', port: 3 }, { gatewayId: 'g2', port: 2 }]
  test('are the ports without a line on that gateway', () => expect(freePorts(lines, 'g1', 8)).toEqual([2, 4, 5, 6, 7, 8]))
  test('include the port the edited line already has', () => expect(freePorts(lines, 'g1', 8, 3)).toEqual([2, 3, 4, 5, 6, 7, 8]))
})
