import type { DialplanGraph, DialplanRoute, SIPTrunkItem } from '@/types'

/** A GXW4108 line: one analog port, with a generated SIP user. */
export const isLine = (trunk: Pick<SIPTrunkItem, 'provider'>) => trunk.provider === 'gxw4108'

/** Numbers a line's incoming calls can ring: the gateway refuses every other route. */
export function ringableRoutes(graph: DialplanGraph): DialplanRoute[] {
  const routes = graph.contexts.find(context => context.phone)?.routes ?? []
  return routes
    .filter(route => !route.readOnly && /^[0-9]{1,20}$/.test(route.extension) && !(route.steps ?? []).some(step => step.kind === 'goto'))
    .sort((a, b) => a.extension.localeCompare(b.extension, undefined, { numeric: true }))
}
