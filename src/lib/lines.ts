import type { DialplanGraph, DialplanRoute, GatewayItem, SIPTrunkItem } from '@/types'

/** A PSTN gateway line: one analog port, with a generated SIP user. */
export const isLine = (trunk: Pick<SIPTrunkItem, 'provider'>) => trunk.provider === 'pstn'

/** Numbers a line's incoming calls can ring: the gateway refuses every other route. */
export function ringableRoutes(graph: DialplanGraph): DialplanRoute[] {
  const routes = graph.contexts.find(context => context.phone)?.routes ?? []
  return routes
    .filter(route => !route.readOnly && /^[0-9]{1,20}$/.test(route.extension) && !(route.steps ?? []).some(step => step.kind === 'goto'))
    .sort((a, b) => a.extension.localeCompare(b.extension, undefined, { numeric: true }))
}

/** The ports of a gateway with no line, plus `own`, the one the line being edited has. */
export function freePorts(lines: Pick<SIPTrunkItem, 'gatewayId' | 'port'>[], gatewayId: string, count: number, own?: number): number[] {
  const taken = new Set(lines.filter(line => line.gatewayId === gatewayId && line.port !== own).map(line => line.port))
  return Array.from({ length: count }, (_, index) => index + 1).filter(port => !taken.has(port))
}

/** Where to type a line's values on the device. */
export const gatewaySetup = (model: GatewayItem['model']) => model === 'gxw4108'
  ? 'On the GXW4108, set the server in Profile 1. Under Channels, on the port for this line, use the username as SIP User ID and Authentication ID, and the password as Authen Password.'
  : 'On your gateway, give the port for this line its own SIP account with these values.'
