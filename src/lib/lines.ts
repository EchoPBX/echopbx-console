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

/** The line saves needed so that exactly the chosen lines reach a flow. `from` is the number it had. */
export function lineChanges(lines: SIPTrunkItem[], chosen: string[], from: string, to: string): { line: SIPTrunkItem; number: string }[] {
  return lines.flatMap(line => {
    const here = from !== '' && line.inboundNumber === from
    // The gateway moves the lines of a flow whose number changes.
    if (chosen.includes(line.id)) return here ? [] : [{ line, number: to }]
    return here ? [{ line, number: '' }] : []
  })
}

export function freeNumber(taken: string[]): string {
  let number = 600
  while (taken.includes(String(number))) number++
  return String(number)
}

/** Where a line's incoming calls go, in words. */
export function lineDestination(line: SIPTrunkItem, flows: { name: string; number: string }[]): string {
  if (!line.inboundNumber) return 'No destination yet'
  const flow = flows.find(item => item.number === line.inboundNumber)
  return flow ? `Goes to ${flow.name}` : `Rings ${line.inboundNumber}`
}
