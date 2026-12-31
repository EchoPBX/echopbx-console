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

// What an established session can also do: re-INVITE (hold) and REFER (transfer).
class FakeDialog {
  sessionDescriptionHandlerOptionsReInvite: any = {}
  reInvite?: any
  referred?: any
  referOptions?: any
}

class FakeInvitation extends FakeDialog {
  async invite(options: any) { this.reInvite = options }
  async refer(target: any, options: any) { this.referred = target; this.referOptions = options }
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

const { EchoSoftphone, normalizeDialNumber } = await import('../src/lib/softphone')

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
    const calls: any[] = []
    const outcomes: string[] = []
    let busy = false
    const phone = new EchoSoftphone((state, message) => { states.push(state); if (message) messages.push(message) }, (call, outcome) => { calls.push(call); if (outcome) outcomes.push(outcome) }, () => busy)
    await phone.register({
      websocketUrl: 'wss://gateway.example.test/v1/softphone/ws',
      sipUri: 'sip:1001@pbx.example.test',
      authorizationUsername: '1001',
      authorizationPassword: 'test-secret',
      turnServers: [],
    }, '1001')
    return { phone, states, messages, calls, outcomes, setBusy: (value: boolean) => { busy = value }, userAgent: FakeUserAgent.latest! }
  }

  test('normalizes and starts outbound calls, mutes microphone, then hangs up', async () => {
    const { phone, states, calls } = await connectedSoftphone()
    await phone.call(' (555) 123-4567 ', '1001')

    const inviter = FakeInviter.latest!
    expect(inviter.target.user).toBe('5551234567')
    expect(calls.at(-1)).toMatchObject({ direction: 'outgoing', phase: 'calling' })

    inviter.state = sessionState.Established
    inviter.stateChange.emit(sessionState.Established)
    expect(calls.at(-1).phase).toBe('active')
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
    const { phone, states, calls } = await connectedSoftphone()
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
    expect(calls.at(-1)).toBeNull()
  })

  test('forces browser media through TURN rather than direct to Asterisk', async () => {
    const { userAgent } = await connectedSoftphone()
    expect(userAgent.configuration.sessionDescriptionHandlerFactoryOptions.peerConnectionConfiguration.iceTransportPolicy).toBe('relay')
  })

  test('shows why a call failed and keeps the line ready', async () => {
    const { phone, states, messages, calls, outcomes } = await connectedSoftphone()
    await phone.call('2001', '1001')
    FakeInviter.latest!.reject(503, 'Service Unavailable')
    await Promise.resolve()
    expect(outcomes).toEqual(['failed'])

    expect(calls.at(-1)).toBeNull()
    expect(states.at(-1)).toBe('registered')
    expect(messages.at(-1)).toBe('That extension has no phone registered right now.')
  })

  test('receives an incoming call and answers, mutes, and ends it', async () => {
    const { phone, states, calls, userAgent } = await connectedSoftphone()
    const invitation = new FakeInvitation()
    userAgent.configuration.delegate.onInvite(invitation)

    expect(calls.at(-1)).toMatchObject({ from: 'caller', to: '1001', direction: 'incoming', startedAt: null, phase: 'incoming' })
    await phone.answer()
    expect(calls.at(-1).phase).toBe('active')
    expect(calls.at(-1).startedAt).toEqual(expect.any(Number))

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

    await expect(phone.answer()).rejects.toThrow('The call could not be answered.')
    expect(states.at(-1)).toBe('registered')
    invitation.failAccept = false
    await phone.answer()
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

  test('turns calls away while another line is on a call', async () => {
    const { setBusy, userAgent, calls } = await connectedSoftphone()
    setBusy(true)
    const invitation = new FakeInvitation()
    userAgent.configuration.delegate.onInvite(invitation)

    expect(invitation.rejectOptions).toMatchObject({ statusCode: 486 })
    expect(calls).toEqual([])
  })

  test('a transport drop during a call leaves the call as it was', async () => {
    const { phone, userAgent, calls } = await connectedSoftphone()
    userAgent.configuration.delegate.onInvite(new FakeInvitation())
    await phone.answer()
    userAgent.configuration.delegate.onDisconnect(new Error('socket closed'))

    expect(calls.at(-1).phase).toBe('active')
    await phone.disconnect()
  })

  test('declines a call that is hung up while the answer is on its way', async () => {
    const { phone, userAgent, outcomes } = await connectedSoftphone()
    const invitation = new FakeInvitation()
    userAgent.configuration.delegate.onInvite(invitation)
    invitation.state = sessionState.Establishing
    await phone.hangup()

    expect(invitation.rejectOptions).toMatchObject({ statusCode: 603 })
    expect(outcomes).toEqual(['declined'])
  })

  test('registering again stops the previous connection first', async () => {
    const { phone, userAgent } = await connectedSoftphone()
    await phone.register({ websocketUrl: 'wss://gateway.example.test/v1/softphone/ws', sipUri: 'sip:1001@pbx.example.test', authorizationUsername: '1001', authorizationPassword: 'test-secret', turnServers: [] }, '1001')

    expect(userAgent.stopped).toBe(true)
    expect(FakeUserAgent.latest).not.toBe(userAgent)
    await phone.disconnect()
  })

  test('drops the trunk zero written after a country code', () => {
    expect(normalizeDialNumber('+44 (0)20 7946-0000')).toBe('+442079460000')
    expect(normalizeDialNumber('12+3')).toBe('')
    expect(normalizeDialNumber('5')).toBe('')
  })

  async function answeredCall() {
    const phone = await connectedSoftphone()
    const invitation = new FakeInvitation()
    phone.userAgent.configuration.delegate.onInvite(invitation)
    await phone.phone.answer()
    return { ...phone, invitation, microphone: invitation.sessionDescriptionHandler.microphone }
  }

  const notify = (status: string) => ({ accept: async () => {}, request: { body: `SIP/2.0 ${status}` } })

  test('holds and resumes the call once the other end accepts', async () => {
    const { phone, invitation, calls, microphone } = await answeredCall()
    const holding = phone.setHeld(true)
    expect(invitation.sessionDescriptionHandlerOptionsReInvite.hold).toBe(true)
    invitation.reInvite.requestDelegate.onAccept()
    await holding
    expect(calls.at(-1).held).toBe(true)
    expect(microphone.enabled).toBe(false)

    await phone.setMuted(false)
    expect(microphone.enabled).toBe(false)

    const resuming = phone.setHeld(false)
    invitation.reInvite.requestDelegate.onAccept()
    await resuming
    expect(calls.at(-1).held).toBe(false)
    expect(microphone.enabled).toBe(true)
  })

  test('stays off hold when the hold is refused', async () => {
    const { phone, invitation, calls, microphone } = await answeredCall()
    const holding = phone.setHeld(true)
    invitation.reInvite.requestDelegate.onReject()
    await expect(holding).rejects.toThrow('could not be put on hold')
    expect(calls.at(-1).held).toBeFalsy()
    expect(invitation.sessionDescriptionHandlerOptionsReInvite.hold).toBe(false)
    expect(microphone.enabled).toBe(true)
  })

  test('transfers the caller and ends its own leg when told it worked', async () => {
    const { phone, invitation, calls, outcomes } = await answeredCall()
    const transferring = phone.transfer('2002')
    expect(invitation.referred.user).toBe('2002')
    expect(calls.at(-1).transferring).toBe(true)
    invitation.referOptions.requestDelegate.onAccept()
    await transferring
    expect(calls.at(-1).transferredTo).toBe('2002')

    invitation.referOptions.onNotify(notify('100 Trying'))
    expect(calls.at(-1)).not.toBeNull()
    invitation.referOptions.onNotify(notify('200 OK'))
    await Promise.resolve()
    expect(calls.at(-1)).toBeNull()
    expect(outcomes).toEqual(['answered'])
  })

  test('keeps the call when the transfer is refused', async () => {
    const { phone, invitation, calls } = await answeredCall()
    const transferring = phone.transfer('2999')
    invitation.referOptions.requestDelegate.onReject({ message: { statusCode: 404 } })
    await expect(transferring).rejects.toThrow('does not exist')
    expect(calls.at(-1)).toMatchObject({ phase: 'active', transferring: false })
  })

  test('keeps the call when the transfer fails after being accepted', async () => {
    const { phone, invitation, calls, messages } = await answeredCall()
    const transferring = phone.transfer('2002')
    invitation.referOptions.requestDelegate.onAccept()
    await transferring
    invitation.referOptions.onNotify(notify('503 Service Unavailable'))

    expect(calls.at(-1)).toMatchObject({ phase: 'active', transferring: false, transferredTo: undefined })
    expect(messages.at(-1)).toContain('still with you')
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
