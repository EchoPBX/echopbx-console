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
export type ExtensionItem = { id: string; number: string; name: string; provisioningState?: 'pending' | 'active' | 'error'; softphoneEnabled?: boolean; externalSipEnabled?: boolean; outsideCallsEnabled?: boolean }
export type SipAccount = { server: string; username: string; password: string; transport: 'udp' | 'tcp' | 'tls' }
export type ContactItem = { id: string; name: string; number: string }
export type CallRecordItem = { id: string; direction: 'incoming' | 'outgoing'; remoteNumber: string; extensionNumber?: string; startedAt: string; endedAt: string; disposition: 'answered' | 'missed' | 'cancelled' | 'failed' }
export type UserItem = { id: string; email: string; name: string; role: string }
export type SIPTrunkItem = { id: string; name: string; provider: 'generic' | 'twilio' | 'pstn'; sipDomain: string; outboundProxy: string; authType: 'ip_acl' | 'credentials'; authUsername?: string; hasCredentials: boolean; enabled: boolean; provisioningState: 'pending' | 'active' | 'error'; inboundNumber?: string; gatewayId?: string; port?: number }
/** Whether a line's gateway port has registered with Asterisk. "unknown" means EchoPBX cannot tell. */
export type LineStatus = { registration: 'registered' | 'unregistered' | 'unknown'; address?: string; device?: string; expiresAt?: string; roundTripMillis?: number; failures: { at: string; address: string; reason: string }[] }
export type GatewayItem = { id: string; name: string; model: 'gxw4108' | 'other'; ports: number }
export type DialplanStepKind = 'answer' | 'dial' | 'playback' | 'wait' | 'hangup' | 'goto' | 'noop' | 'unknown'
export type DialplanStep = {
  kind: DialplanStepKind
  endpointId?: string
  timeout?: number
  media?: string
  seconds?: number
  cause?: number
  context?: string
  extension?: string
  priority?: string
  targetStep?: number
  text?: string
  app?: string
  appData?: string
}
export type DialplanRoute = {
  id?: string
  context: string
  extension: string
  name: string
  managed: boolean
  readOnly: boolean
  readOnlyReason?: string
  steps: DialplanStep[]
  published?: boolean
}
export type DialplanContext = { name: string; phone: boolean; routes: DialplanRoute[] }
export type DialplanGraph = { phoneContext: string; asterisk: 'connected' | 'unavailable' | 'not_configured' | string; contexts: DialplanContext[] }
export type SessionProfile = { id: string; name: string; email: string }
