export type AriStatus = {
  state: 'connected' | 'disconnected' | 'not_configured' | 'error' | string
  last_error?: string
  last_event?: string
  event_count: number
}

export type DevStatus = {
  service: string
  time: string
  state?: string
  asterisk_ari?: AriStatus
  asterisk_realtime?: { state: string; last_error?: string }
  database?: { state: string; method: string; checked_at?: string }
}

export type LoadState = 'loading' | 'online' | 'offline'
export type ExtensionItem = { id: string; number: string; name: string; provisioningState?: 'pending' | 'active' | 'error' }
export type ContactItem = { id: string; name: string; number: string }
export type CallRecordItem = { id: string; direction: 'incoming' | 'outgoing'; remoteNumber: string; extensionNumber?: string; startedAt: string; endedAt: string; disposition: 'answered' | 'missed' | 'cancelled' | 'failed' }
export type UserItem = { id: string; email: string; name: string; role: string }
export type SIPTrunkItem = { id: string; name: string; provider: 'generic' | 'twilio'; sipDomain: string; outboundProxy: string; authType: 'ip_acl' | 'credentials'; authUsername?: string; hasCredentials: boolean; enabled: boolean; provisioningState: 'pending' | 'active' | 'error' }
export type DialplanRule = { id: string; context: string; extension: string; priority: number; app: string; appData: string }
export type SessionProfile = { id: string; name: string; email: string }
