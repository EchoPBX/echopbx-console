/** One link between this tenant and a peer tenant, as returned by GET /v1/tenant-links. */
export type TenantLink = {
  id: string
  state: 'pending' | 'accepted' | 'revoked'
  /** outgoing means this tenant sent the request */
  direction: 'incoming' | 'outgoing'
  peerNumber: number
  /** Empty only while outgoing and pending. */
  peerName: string
  /** Extensions of this tenant the peer may call. Always present. */
  myExtensionIds: string[]
  /** Empty unless accepted. Always present. */
  peerExtensions: { number: string; name: string }[]
}

/** The string a phone dials to reach an extension of the peer tenant. */
export const dialString = (tenantNumber: number, extension: string) => `*${tenantNumber}*${extension}`

/**
 * True only for a membership of this tenant with role owner or admin.
 * Use the memberships list, not the effective role: a platform admin looks like an owner everywhere.
 */
export function isOwnAdmin(memberships: { tenantId: string; role: string }[], tenantId: string): boolean {
  return memberships.some(membership => membership.tenantId === tenantId && (membership.role === 'owner' || membership.role === 'admin'))
}
