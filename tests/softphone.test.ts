import { beforeEach, describe, expect, mock, test } from 'bun:test'

const sessionState = {
  Initial: 'Initial',
  Establishing: 'Establishing',
  Established: 'Established',
  Terminated: 'Terminated',
}

class StateChange<T> {
  private listeners = new Set<(state: T) => void>()
  addListener(listener: (state: T) => void) { this.listeners.add(listener) }
  removeListener(listener: (state: T) => void) { this.listeners.delete(listener) }
  emit(state: T) { this.listeners.forEach((listener) => listener(state)) }
}

class FakeUserAgent {
  static latest?: FakeUserAgent
  configuration: any
  stopped = false
  constructor(configuration: any) { this.configuration = configuration; FakeUserAgent.latest = this }
  static makeURI(value: string) {
    const match = /^(?:sip:)?([^@]+)@([^;>]+)$/.exec(value)
    if (!match) return undefined
    return { user: match[1], host: match[2], toString: () => value.startsWith('sip:') ? value : `sip:${value}` }
  }
  async start() {}
  async stop() { this.stopped = true }
  async reconnect() { this.configuration.delegate.onConnect() }
}

class FakeRegisterer {
  static latest?: FakeRegisterer
  static failNextRegistration = false
  state = 'Unregistered'
  stateChange = new StateChange<string>()
  registerCount = 0
  constructor(_userAgent: FakeUserAgent) { FakeRegisterer.latest = this }
  async register() {
    this.registerCount += 1
    if (FakeRegisterer.failNextRegistration) {
      FakeRegisterer.failNextRegistration = false
      throw new Error('registration rejected')
    }
    this.state = 'Registered'
    this.stateChange.emit('Registered')
  }
  async unregister() { this.state = 'Unregistered'; this.stateChange.emit('Unregistered') }
}

class FakeInvitation {
  state = sessionState.Initial
  stateChange = new StateChange<string>()
  rejectOptions?: { statusCode?: number; reasonPhrase?: string }
  failAccept = false
  infoOptions?: any
  readonly sessionDescriptionHandler = fakeDescriptionHandler()
  remoteIdentity = { uri: { user: 'caller', toString: () => 'sip:caller@example.test' } }
  localIdentity = { uri: { user: '1001', toString: () => 'sip:1001@example.test' } }
  async accept() {
    if (this.failAccept) throw new Error('microphone permission denied')
    this.state = sessionState.Established
    this.stateChange.emit(this.state)
  }
  async reject(options: { statusCode?: number; reasonPhrase?: string }) { this.rejectOptions = options; this.state = sessionState.Terminated; this.stateChange.emit(this.state) }
  async bye() { this.state = sessionState.Terminated; this.stateChange.emit(this.state) }
  async info(options: any) { this.infoOptions = options }
}

class FakeInviter {
  static latest?: FakeInviter
  static nextInvitePromise?: Promise<void>
  state = sessionState.Initial
  stateChange = new StateChange<string>()
  target: any
  readonly sessionDescriptionHandler = fakeDescriptionHandler()
  cancelled = false
  ended = false
  requestDelegate?: { onReject?: (response: any) => void }
  infoOptions?: any
  constructor(_userAgent: FakeUserAgent, target: any) { this.target = target; FakeInviter.latest = this }
  async invite(options?: { requestDelegate?: { onReject?: (response: any) => void } }) { this.requestDelegate = options?.requestDelegate; this.state = sessionState.Establishing; if (FakeInviter.nextInvitePromise) await FakeInviter.nextInvitePromise }
  reject(code: number, reasonPhrase: string) {
    this.state = sessionState.Terminated
    this.stateChange.emit(sessionState.Terminated)
    this.requestDelegate?.onReject?.({ message: { statusCode: code, reasonPhrase } })
  }
  async cancel() { this.cancelled = true; this.state = sessionState.Terminated; this.stateChange.emit(this.state) }
  async bye() { this.ended = true; this.state = sessionState.Terminated; this.stateChange.emit(this.state) }
  async info(options: any) { this.infoOptions = options }
}

function fakeDescriptionHandler() {
  const microphone = { kind: 'audio', enabled: true }
  const sentDTMF: Array<{ tones: string; options: unknown }> = []
  return {
    remoteMediaStream: undefined,
    peerConnection: { getSenders: () => [{ track: microphone }] },
    microphone,
    sentDTMF,
    sendDtmf: (tones: string, options: unknown) => { sentDTMF.push({ tones, options }); return true },
  }
}

mock.module('sip.js', () => ({
  Invitation: FakeInvitation,
  Inviter: FakeInviter,
  Registerer: FakeRegisterer,
  SessionState: sessionState,
  UserAgent: FakeUserAgent,
}))
mock.module('sip.js/lib/platform/web', () => ({}))

const { EchoSoftphone } = await import('../src/lib/softphone')

describe('EchoSoftphone call lifecycle', () => {
  beforeEach(() => {
    FakeUserAgent.latest = undefined
    FakeRegisterer.latest = undefined
    FakeRegisterer.failNextRegistration = false
    FakeInviter.latest = undefined
    FakeInviter.nextInvitePromise = undefined
  })

  async function connectedSoftphone() {
    const states: string[] = []
    const messages: string[] = []
    const calls: unknown[] = []
    const phone = new EchoSoftphone((state, message) => { states.push(state); if (message) messages.push(message) }, (call) => calls.push(call))
    await phone.register({
      websocketUrl: 'wss://gateway.example.test/v1/softphone/ws',
      sipUri: 'sip:1001@pbx.example.test',
      authorizationUsername: '1001',
      authorizationPassword: 'test-secret',
      turnServers: [],
    }, '1001')
    return { phone, states, messages, calls, userAgent: FakeUserAgent.latest! }
  }

  test('normalizes and starts outbound calls, mutes microphone, then hangs up', async () => {
    const { phone, states, calls } = await connectedSoftphone()
    await phone.call(' (555) 123-4567 ', '1001')

    const inviter = FakeInviter.latest!
    expect(inviter.target.user).toBe('5551234567')
    expect(states).toContain('calling')
    expect((calls.at(-1) as any).direction).toBe('outgoing')

    inviter.state = sessionState.Established
    inviter.stateChange.emit(sessionState.Established)
    expect(states.at(-1)).toBe('in_call')
    expect(phone.isMuted).toBe(false)
    await phone.setMuted(true)
    expect(inviter.sessionDescriptionHandler.microphone.enabled).toBe(false)
    await phone.hangup()
    expect(inviter.ended).toBe(true)
    expect(calls.at(-1)).toBeNull()
  })

  test('sends an in-call DTMF tone over the session description handler', async () => {
    const { phone } = await connectedSoftphone()
    await phone.call('8000', '1001')
    const inviter = FakeInviter.latest!
    inviter.state = sessionState.Established
    inviter.stateChange.emit(sessionState.Established)

    await phone.sendDTMF('4')
    expect(inviter.sessionDescriptionHandler.sentDTMF).toEqual([{ tones: '4', options: { duration: 150, interToneGap: 70 } }])
  })

  test('falls back to SIP INFO when browser RTP DTMF is unavailable', async () => {
    const { phone } = await connectedSoftphone()
    await phone.call('8000', '1001')
    const inviter = FakeInviter.latest!
    inviter.state = sessionState.Established
    inviter.stateChange.emit(sessionState.Established)
    inviter.sessionDescriptionHandler.sendDtmf = () => false

    await phone.sendDTMF('#')
    expect(inviter.infoOptions).toEqual({ requestOptions: { body: {
      contentType: 'application/dtmf-relay',
      contentDisposition: 'render',
      content: 'Signal=#\r\nDuration=150',
    } } })
  })

  test('rejects DTMF before a call is established and rejects invalid keys', async () => {
    const { phone } = await connectedSoftphone()
    await expect(phone.sendDTMF('1')).rejects.toThrow('There is no connected call')
    await phone.call('8000', '1001')
    const inviter = FakeInviter.latest!
    inviter.state = sessionState.Established
    inviter.stateChange.emit(sessionState.Established)
    await expect(phone.sendDTMF('A')).rejects.toThrow('Enter a valid DTMF key')
  })

  test('ignores a late closed-peer rejection after the call was intentionally ended', async () => {
    const { phone, states } = await connectedSoftphone()
    let rejectInvite!: (error: Error) => void
    FakeInviter.nextInvitePromise = new Promise<void>((_resolve, reject) => { rejectInvite = reject })
    const callAttempt = phone.call('2001', '1001')
    const inviter = FakeInviter.latest!

    await phone.hangup()
    rejectInvite(new Error('Peer connection closed.'))
    await callAttempt

    expect(inviter.cancelled).toBe(true)
    expect(states.at(-1)).toBe('registered')
    expect(states).not.toContain('error')
  })

  test('forces browser media through TURN rather than direct to Asterisk', async () => {
    const { userAgent } = await connectedSoftphone()
    expect(userAgent.configuration.sessionDescriptionHandlerFactoryOptions.peerConnectionConfiguration.iceTransportPolicy).toBe('relay')
  })

  test('shows the SIP rejection reason after a failed call attempt', async () => {
    const { phone, states, messages, calls } = await connectedSoftphone()
    await phone.call('2001', '1001')
    FakeInviter.latest!.reject(503, 'Service Unavailable')

    expect(calls.at(-1)).toBeNull()
    expect(states.at(-1)).toBe('registered')
    expect(messages.at(-1)).toBe('That extension has no phone registered right now.')
  })

  test('receives an incoming call and answers, mutes, and ends it', async () => {
    const { phone, states, calls, userAgent } = await connectedSoftphone()
    const invitation = new FakeInvitation()
    userAgent.configuration.delegate.onInvite(invitation)

    expect(states.at(-1)).toBe('ringing')
    expect(calls.at(-1)).toMatchObject({ from: 'caller', to: '1001', direction: 'incoming', startedAt: null })
    await phone.answer()
    expect(states.at(-1)).toBe('in_call')
    expect((calls.at(-1) as any).startedAt).toEqual(expect.any(Number))

    await phone.setMuted(true)
    expect(invitation.sessionDescriptionHandler.microphone.enabled).toBe(false)
    await phone.hangup()
    expect(calls.at(-1)).toBeNull()
    expect(states.at(-1)).toBe('registered')
  })

  test('declines incoming calls and returns to registered state', async () => {
    const { phone, states, userAgent } = await connectedSoftphone()
    const invitation = new FakeInvitation()
    userAgent.configuration.delegate.onInvite(invitation)
    await phone.hangup()

    expect(invitation.rejectOptions).toMatchObject({ statusCode: 603, reasonPhrase: 'Decline' })
    expect(states.at(-1)).toBe('registered')
  })

  test('keeps a ringing call answerable when microphone setup fails', async () => {
    const { phone, states, userAgent } = await connectedSoftphone()
    const invitation = new FakeInvitation()
    invitation.failAccept = true
    userAgent.configuration.delegate.onInvite(invitation)

    await expect(phone.answer()).rejects.toThrow('microphone permission denied')
    expect(states.at(-1)).toBe('ringing')
    invitation.failAccept = false
    await phone.answer()
    expect(states.at(-1)).toBe('in_call')
    await phone.hangup()
  })

  test('rejects a second incoming call as busy without replacing the active call', async () => {
    const { phone, userAgent, calls } = await connectedSoftphone()
    const first = new FakeInvitation()
    const second = new FakeInvitation()
    userAgent.configuration.delegate.onInvite(first)
    userAgent.configuration.delegate.onInvite(second)

    expect(second.rejectOptions).toMatchObject({ statusCode: 486, reasonPhrase: 'Busy Here' })
    expect(calls.at(-1)).toMatchObject({ from: 'caller', to: '1001', direction: 'incoming' })
    await phone.hangup()
  })

  test('refuses non-WSS signaling outside loopback development', async () => {
    const phone = new EchoSoftphone(() => {}, () => {})
    await expect(phone.register({
      websocketUrl: 'https://gateway.example.test/v1/softphone/ws',
      sipUri: 'sip:1001@pbx.example.test',
      authorizationUsername: '1001',
      authorizationPassword: 'test-secret',
      turnServers: [],
    }, '1001')).rejects.toThrow('Softphone signaling must use secure WSS')
  })

  test('rejects invalid dial strings before creating an INVITE', async () => {
    const { phone } = await connectedSoftphone()
    await expect(phone.call('not a number', '1001')).rejects.toThrow('Enter a valid phone number or extension')
    expect(FakeInviter.latest).toBeUndefined()
  })

  test('rejects comma pause characters that the SIP dialer cannot route', async () => {
    const { phone } = await connectedSoftphone()
    await expect(phone.call('555,1234', '1001')).rejects.toThrow('Enter a valid phone number or extension')
    expect(FakeInviter.latest).toBeUndefined()
  })

  test('reconnects the SIP transport and refreshes the extension registration', async () => {
    const { phone, states, userAgent } = await connectedSoftphone()
    const registerer = FakeRegisterer.latest!
    userAgent.configuration.delegate.onDisconnect(new Error('socket closed'))
    expect(states.at(-1)).toBe('reconnecting')

    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(registerer.registerCount).toBe(2)
    expect(states.at(-1)).toBe('registered')
    await phone.disconnect()
  })

  test('does not reconnect after an intentional disconnect', async () => {
    const { phone, states, userAgent } = await connectedSoftphone()
    const registerer = FakeRegisterer.latest!
    userAgent.configuration.delegate.onDisconnect(new Error('socket closed'))
    await phone.disconnect()
    await new Promise((resolve) => setTimeout(resolve, 10))

    expect(registerer.registerCount).toBe(1)
    expect(states.at(-1)).toBe('offline')
  })

  test('cleans up the transport when initial SIP registration fails', async () => {
    const states: string[] = []
    const phone = new EchoSoftphone((state) => states.push(state), () => {})
    FakeRegisterer.failNextRegistration = true
    await expect(phone.register({
      websocketUrl: 'wss://gateway.example.test/v1/softphone/ws',
      sipUri: 'sip:1001@pbx.example.test',
      authorizationUsername: '1001',
      authorizationPassword: 'test-secret',
      turnServers: [],
    }, '1001')).rejects.toThrow('registration rejected')

    expect(FakeUserAgent.latest?.stopped).toBe(true)
    expect(states.at(-1)).toBe('error')
  })
})
