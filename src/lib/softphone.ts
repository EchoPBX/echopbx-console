import { Invitation, Inviter, Registerer, SessionState, UserAgent, type Session } from 'sip.js'
import * as Web from 'sip.js/lib/platform/web'

export type SoftphoneCredentials = {
  websocketUrl: string
  sipUri: string
  authorizationUsername: string
  authorizationPassword: string
  turnServers: RTCIceServer[]
}
/** The line's connection to the phone system. A call's progress is CallInfo.phase. */
export type LineState = 'offline' | 'connecting' | 'reconnecting' | 'registering' | 'registered' | 'error'
export type CallPhase = 'incoming' | 'answering' | 'calling' | 'ringing' | 'active' | 'ending'
export type CallInfo = { from: string; to: string; direction: 'incoming' | 'outgoing'; startedAt: number | null; phase: CallPhase; audioBlocked?: boolean; held?: boolean; holdPending?: boolean; transferring?: boolean; transferredTo?: string }
export type CallOutcome = 'answered' | 'missed' | 'declined' | 'elsewhere' | 'no_answer' | 'failed'

const MAX_RECONNECTION_ATTEMPTS = 3
const RECONNECTION_DELAY_MS = 4000

/** SIP signaling is WSS to EchoPBX. Browser credentials are held only in this object. */
export class EchoSoftphone {
  private userAgent?: UserAgent
  private registerer?: Registerer
  private session?: Session
  private inviter?: Inviter
  private invitation?: Invitation
  private callInfo?: CallInfo
  private muted = false
  private shouldBeConnected = false
  private attemptingReconnection = false
  private reconnectionAttempt = 0
  private reconnectTimer?: ReturnType<typeof setTimeout>
  private remoteAudio?: HTMLAudioElement
  private line: LineState = 'offline'
  private outcome?: CallOutcome
  private endRequested = false
  private onState: (state: LineState, message?: string) => void
  private onCall: (call: CallInfo | null, outcome?: CallOutcome) => void
  private busyElsewhere: () => boolean

  constructor(onState: (state: LineState, message?: string) => void, onCall: (call: CallInfo | null, outcome?: CallOutcome) => void, busyElsewhere: () => boolean = () => false) {
    this.onState = onState
    this.onCall = onCall
    this.busyElsewhere = busyElsewhere
  }

  async register(credentials: SoftphoneCredentials, extension: string): Promise<void> {
    const signalingURL = new URL(credentials.websocketUrl)
    const localDevelopmentSocket = signalingURL.protocol === 'ws:'
      && window.location.protocol === 'http:'
      && isLoopbackHost(window.location.hostname)
      && isLoopbackHost(signalingURL.hostname)
    if (signalingURL.protocol !== 'wss:' && !localDevelopmentSocket) {
      throw new Error('Softphone signaling must use secure WSS')
    }
    const uri = UserAgent.makeURI(credentials.sipUri)
    if (!uri) throw new Error('Invalid SIP URI')
    if (this.session && this.session.state !== SessionState.Terminated) throw new Error('Finish the call before reconnecting this line')
    // A line that failed still has its old connection, which would keep retrying.
    if (this.userAgent) await this.disconnect()
    this.report('connecting')
    const userAgent = new UserAgent({
      uri,
      authorizationUsername: credentials.authorizationUsername,
      authorizationPassword: credentials.authorizationPassword,
      transportOptions: { server: credentials.websocketUrl },
      sessionDescriptionHandlerFactoryOptions: {
        // Keep browser media off the Asterisk-facing network path. The browser
        // uses TURN; Asterisk must be allowed to exchange media with that relay.
        peerConnectionConfiguration: {
          iceServers: credentials.turnServers,
          iceTransportPolicy: 'relay',
        },
      },
      delegate: {
        onConnect: () => this.handleTransportConnect(),
        onDisconnect: (error) => this.handleTransportDisconnect(error),
        onInvite: (invitation) => this.receiveInvitation(invitation, extension),
      },
      userAgentString: `EchoPBX/${extension}`,
    })
    this.userAgent = userAgent
    this.shouldBeConnected = true
    try {
      await userAgent.start()
    } catch (error) {
      this.shouldBeConnected = false
      try { await userAgent.stop() } catch { /* start failed before a clean stop was possible */ }
      this.userAgent = undefined
      this.report('error', 'Could not reach the phone system. Check your connection and try again.')
      throw error
    }
    this.report('registering')
    const registerer = new Registerer(userAgent)
    this.registerer = registerer
    registerer.stateChange.addListener((state) => {
      if (state === 'Registered') this.report('registered')
      if (state === 'Unregistered') this.report('offline')
    })
    let registrationFailure = ''
    let resolveRegistration!: () => void
    let rejectRegistration!: (error: Error) => void
    const registrationConfirmed = new Promise<void>((resolve, reject) => {
      resolveRegistration = resolve
      rejectRegistration = reject
    })
    const registrationListener = (state: string) => {
      if (state === 'Registered') resolveRegistration()
      if (state === 'Unregistered' || state === 'Terminated') {
        // SIP.js transitions state before invoking the REGISTER request's
        // onReject delegate; defer so the actual status/reason can be included.
        queueMicrotask(() => rejectRegistration(new Error(registrationFailure || 'The phone system refused this line. Ask an administrator.')))
      }
    }
    registerer.stateChange.addListener(registrationListener)
    const registrationTimeout = setTimeout(
      () => rejectRegistration(new Error('The phone system did not answer. Try again, and tell an administrator if it keeps failing.')),
      15000,
    )
    try {
      await registerer.register({
        requestDelegate: {
          onReject: (response) => {
            registrationFailure = `The phone system refused this line. Ask an administrator. (code ${response.message.statusCode})`
          },
        },
      })
      if (registerer.state === 'Registered') resolveRegistration()
      await registrationConfirmed
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not connect the line'
      await this.disconnect()
      this.report('error', message)
      throw error
    } finally {
      clearTimeout(registrationTimeout)
      registerer.stateChange.removeListener(registrationListener)
    }
  }

  async call(destination: string, from: string): Promise<void> {
    if (!this.userAgent || !this.registerer || this.registerer.state !== 'Registered') throw new Error('Phone is not registered')
    if (this.session && this.session.state !== SessionState.Terminated) throw new Error('A call is already active')
    const normalized = normalizeDialNumber(destination)
    if (!normalized) throw new Error('Enter a valid phone number or extension')
    const target = UserAgent.makeURI(`sip:${normalized}@${this.userAgent.configuration.uri?.host}`)
    if (!target) throw new Error('Could not create call destination')
    const inviter = new Inviter(this.userAgent, target, {
      sessionDescriptionHandlerOptions: { constraints: { audio: true, video: false } },
    })
    this.session = inviter
    this.inviter = inviter
    this.outcome = undefined
    this.endRequested = false
    this.callInfo = { from, to: normalized, direction: 'outgoing', startedAt: null, phase: 'calling' }
    this.onCall(this.callInfo)
    inviter.stateChange.addListener((state) => {
      if (state === SessionState.Established) {
        this.markCallEstablished()
        this.attachRemoteAudio(inviter)
      }
      if (state === SessionState.Terminated) {
        // SIP.js reports why an INVITE was refused just after terminating it.
        queueMicrotask(() => { if (this.session === inviter) this.clearSession() })
      }
    })
    try {
      await inviter.invite({
        requestDelegate: {
          onProgress: (response) => {
            if (this.session === inviter && response.message.statusCode === 180) this.setPhase('ringing')
          },
          onReject: (response) => {
            const code = response.message.statusCode
            this.outcome = [408, 480, 487].includes(code ?? 0) ? 'no_answer' : 'failed'
            const detail = callFailure(code)
            if (detail) this.report(this.line, detail)
          },
        },
      })
    } catch (error) {
      // CANCEL/BYE can close the WebRTC peer connection while SIP.js is still
      // resolving the original INVITE promise. That late rejection belongs to
      // a call the user ended and must not be reported (or clear a newer call).
      if (this.endRequested || (this.session && this.session !== inviter)) return
      this.outcome = 'failed'
      if (this.session === inviter) this.clearSession()
      throw new Error(mediaFailure(error, 'The call could not be started. Try again.'), { cause: error })
    }
  }

  async answer(): Promise<void> {
    const invitation = this.invitation
    if (!invitation || invitation.state !== SessionState.Initial) throw new Error('There is no incoming call to answer')
    this.setPhase('answering')
    try {
      await invitation.accept({
        sessionDescriptionHandlerOptions: { constraints: { audio: true, video: false } },
      })
    } catch (error) {
      // Declined while the answer was still on its way.
      if (this.endRequested) return
      const currentState = invitation.state as SessionState
      if (this.invitation === invitation && currentState === SessionState.Initial) this.setPhase('incoming')
      throw new Error(mediaFailure(error, 'The call could not be answered.'), { cause: error })
    }
  }

  /** Retries the caller's audio after the browser refused to play it. */
  async enableSound(): Promise<void> {
    if (!this.remoteAudio) return
    await this.remoteAudio.play()
    if (this.callInfo) this.updateCall({ audioBlocked: false })
  }

  async setMuted(muted: boolean): Promise<void> {
    const session = this.session
    if (!session || session.state !== SessionState.Established) throw new Error('There is no connected call to mute')
    const handler = session.sessionDescriptionHandler as Web.SessionDescriptionHandler | undefined
    const senders = handler?.peerConnection?.getSenders().filter((sender) => sender.track?.kind === 'audio') ?? []
    if (!senders.length) throw new Error('Microphone audio is not available')
    this.muted = muted
    senders.forEach((sender) => { if (sender.track) sender.track.enabled = !muted && !this.callInfo?.held })
  }

  /** Puts the other end on hold, or takes them off it. Settles when they answer the request. */
  async setHeld(held: boolean): Promise<void> {
    const session = this.session
    if (!session || session.state !== SessionState.Established) throw new Error('There is no connected call to hold')
    if (this.callInfo?.holdPending) return
    const failure = held ? 'The call could not be put on hold.' : 'The call could not be resumed.'
    const offer = (hold: boolean) => { session.sessionDescriptionHandlerOptionsReInvite = { ...session.sessionDescriptionHandlerOptionsReInvite, hold } as Web.SessionDescriptionHandlerOptions }
    offer(held)
    this.updateCall({ holdPending: true })
    await new Promise<void>((resolve, reject) => {
      const refused = () => {
        offer(!held)
        if (this.session === session) this.updateCall({ holdPending: false })
        reject(new Error(failure))
      }
      session.invite({ requestDelegate: {
        onAccept: () => {
          if (this.session === session) {
            this.updateCall({ held, holdPending: false })
            const handler = session.sessionDescriptionHandler as Web.SessionDescriptionHandler | undefined
            handler?.peerConnection?.getSenders().forEach((sender) => { if (sender.track?.kind === 'audio') sender.track.enabled = !held && !this.muted })
          }
          resolve()
        },
        onReject: refused,
      } }).catch(refused)
    })
  }

  /** Blind transfer: the other end is sent to `destination` and this leg ends. */
  async transfer(destination: string): Promise<void> {
    const session = this.session
    if (!this.userAgent || !session || session.state !== SessionState.Established) throw new Error('There is no connected call to transfer')
    if (this.callInfo?.transferring) return
    const number = normalizeDialNumber(destination)
    const target = number ? UserAgent.makeURI(`sip:${number}@${this.userAgent.configuration.uri?.host}`) : undefined
    if (!target) throw new Error('Enter a valid extension')
    const settle = (change: Partial<CallInfo>) => { if (this.session === session) this.updateCall(change) }
    this.updateCall({ transferring: true })
    await new Promise<void>((resolve, reject) => {
      const refused = (error: Error) => { settle({ transferring: false }); reject(error) }
      session.refer(target, {
        requestDelegate: {
          onAccept: () => { settle({ transferredTo: number }); resolve() },
          onReject: (response) => refused(new Error(transferFailure(response.message.statusCode))),
        },
        // Progress of the transfer, as a status line such as "SIP/2.0 200 OK".
        onNotify: (notification) => {
          void notification.accept()
          const status = Number(/^SIP\/2\.0 (\d{3})/.exec(notification.request.body ?? '')?.[1])
          if (!status || status < 200 || this.session !== session) return
          if (status < 300) {
            if (session.state === SessionState.Established) void session.bye()
            return
          }
          settle({ transferring: false, transferredTo: undefined })
          this.report(this.line, 'The transfer did not go through. The caller is still with you.')
        },
      }).catch((error: unknown) => refused(new Error('The transfer could not be sent. Try again.', { cause: error })))
    })
  }

  async sendDTMF(tone: string): Promise<void> {
    const session = this.session
    if (!session || session.state !== SessionState.Established) throw new Error('There is no connected call to send DTMF on')
    if (!/^[0-9*#]$/.test(tone)) throw new Error('Enter a valid DTMF key')
    const handler = session.sessionDescriptionHandler as Web.SessionDescriptionHandler | undefined
    // Prefer RFC 4733 telephone-event RTP. Some browser/WebRTC combinations do
    // not expose RTCDTMFSender; fall back to the widely supported SIP INFO
    // application/dtmf-relay format in that case.
    if (handler?.sendDtmf?.(tone, { duration: 150, interToneGap: 70 })) return
    try {
      await session.info({ requestOptions: { body: {
        contentType: 'application/dtmf-relay',
        contentDisposition: 'render',
        content: `Signal=${tone}\r\nDuration=150`,
      } } })
    } catch (error) {
      throw new Error('The tone could not be sent.', { cause: error })
    }
  }

  get isMuted(): boolean {
    return this.muted
  }

  async hangup(): Promise<void> {
    const session = this.session
    if (!session) return
    this.endRequested = true
    const unanswered = session.state === SessionState.Initial || session.state === SessionState.Establishing
    if (this.invitation && unanswered) this.outcome = 'declined'
    this.setPhase('ending')
    if (session.state === SessionState.Established) await session.bye()
    else if (this.invitation && unanswered) await this.invitation.reject({ statusCode: 603, reasonPhrase: 'Decline' })
    else if (this.inviter && unanswered) await this.inviter.cancel()
  }

  async disconnect(): Promise<void> {
    this.shouldBeConnected = false
    this.attemptingReconnection = false
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = undefined
    const cleanupErrors: unknown[] = []
    try { await this.hangup() } catch (error) { cleanupErrors.push(error) }
    const registerer = this.registerer
    if (registerer?.state === 'Registered') {
      try { await registerer.unregister() } catch (error) { cleanupErrors.push(error) }
    }
    const userAgent = this.userAgent
    if (userAgent) {
      try { await userAgent.stop() } catch (error) { cleanupErrors.push(error) }
    }
    this.registerer = undefined
    this.userAgent = undefined
    this.reconnectionAttempt = 0
    this.clearSession()
    this.report('offline', cleanupErrors.length ? 'Phone disconnected locally; signaling cleanup could not be confirmed.' : undefined)
  }

  private handleTransportConnect(): void {
    if (!this.shouldBeConnected) return
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = undefined
    this.attemptingReconnection = false
    this.reconnectionAttempt = 0
    const registerer = this.registerer
    if (!registerer) return
    this.report('registering')
    void registerer.register({ requestDelegate: { onAccept: () => this.report('registered') } })
      .catch(() => this.report('error', 'Could not reconnect the line.'))
  }

  private handleTransportDisconnect(error?: Error): void {
    if (!this.shouldBeConnected) return
    this.report('reconnecting', error ? 'The connection dropped. Reconnecting…' : undefined)
    this.scheduleReconnection()
  }

  private scheduleReconnection(): void {
    if (!this.shouldBeConnected || this.attemptingReconnection) return
    const nextAttempt = this.reconnectionAttempt + 1
    if (nextAttempt > MAX_RECONNECTION_ATTEMPTS) {
      this.report('error', 'Phone connection lost.')
      return
    }
    this.reconnectionAttempt = nextAttempt
    this.attemptingReconnection = true
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined
      const userAgent = this.userAgent
      if (!this.shouldBeConnected || !userAgent) {
        this.attemptingReconnection = false
        return
      }
      void userAgent.reconnect()
        .then(() => { this.attemptingReconnection = false })
        .catch(() => {
          this.attemptingReconnection = false
          if (this.reconnectionAttempt >= MAX_RECONNECTION_ATTEMPTS) {
            this.report('error', 'Phone connection lost.')
            return
          }
          this.scheduleReconnection()
        })
    }, nextAttempt === 1 ? 0 : RECONNECTION_DELAY_MS)
  }

  private attachRemoteAudio(session: Session): void {
    const handler = session.sessionDescriptionHandler as Web.SessionDescriptionHandler | undefined
    const stream = handler?.remoteMediaStream
    if (!stream) return
    const audio = new Audio()
    audio.autoplay = true
    audio.srcObject = stream
    this.remoteAudio = audio
    void audio.play().catch(() => { if (this.remoteAudio === audio) this.updateCall({ audioBlocked: true }) })
  }

  private receiveInvitation(invitation: Invitation, extension: string): void {
    if ((this.session && this.session.state !== SessionState.Terminated) || this.busyElsewhere()) {
      void invitation.reject({ statusCode: 486, reasonPhrase: 'Busy Here' })
      return
    }
    const from = invitation.remoteIdentity.uri.user || 'anonymous'
    const to = invitation.localIdentity.uri.user || extension
    this.session = invitation
    this.invitation = invitation
    this.inviter = undefined
    this.outcome = undefined
    this.endRequested = false
    this.callInfo = { from, to, direction: 'incoming', startedAt: null, phase: 'incoming' }
    this.onCall(this.callInfo)
    invitation.delegate = {
      onCancel: (cancel) => {
        // Answered on another device: not a missed call.
        if (/cause\s*=\s*200/i.test(cancel?.request?.getHeader('Reason') ?? '')) this.outcome = 'elsewhere'
      },
    }
    invitation.stateChange.addListener((state) => {
      if (state === SessionState.Established) {
        // Hung up while the answer was on its way.
        if (this.endRequested) { void invitation.bye(); return }
        this.markCallEstablished()
        this.attachRemoteAudio(invitation)
      }
      if (state === SessionState.Terminated && this.session === invitation) this.clearSession()
    })
  }

  private report(state: LineState, message?: string): void {
    this.line = state
    this.onState(state, message)
  }

  private updateCall(change: Partial<CallInfo>): void {
    if (!this.callInfo) return
    this.callInfo = { ...this.callInfo, ...change }
    this.onCall(this.callInfo)
  }

  private setPhase(phase: CallPhase): void {
    this.updateCall({ phase })
  }

  private markCallEstablished(): void {
    this.updateCall({ startedAt: Date.now(), phase: 'active' })
  }

  private clearSession(): void {
    const info = this.callInfo
    const outcome = info && (info.startedAt !== null ? 'answered' : this.outcome ?? (info.direction === 'incoming' ? 'missed' : 'no_answer'))
    this.session = undefined
    this.inviter = undefined
    this.invitation = undefined
    this.callInfo = undefined
    this.outcome = undefined
    this.muted = false
    this.clearAudio()
    if (info) this.onCall(null, outcome)
  }

  private clearAudio(): void {
    if (!this.remoteAudio) return
    this.remoteAudio.pause()
    this.remoteAudio.srcObject = null
    this.remoteAudio = undefined
  }
}

/** The dialable form of what someone typed, or '' when it cannot be dialled. */
export function normalizeDialNumber(value: string): string {
  const trimmed = value.trim()
  // "+44 (0)20" writes the domestic trunk zero, which is not dialled after a country code.
  const cleaned = (trimmed.startsWith('+') ? trimmed.replace(/\(0\)/, '') : trimmed).replace(/[\s().-]/g, '')
  return /^\+?[0-9*#]{2,32}$/.test(cleaned) ? cleaned : ''
}

/** Why a placed call did not go through, in words. '' when there is nothing to say. */
export function callFailure(code: number | undefined): string {
  if (code === 487) return ''
  // Asterisk answers 503 when the dialed extension has no registered phone.
  if (code === 503) return 'That extension has no phone registered right now.'
  if (code === 486 || code === 600) return 'The line is busy. Try again shortly.'
  if (code === 404 || code === 484) return 'That number does not exist. Check it and try again.'
  if (code === 603) return 'The call was declined.'
  if (code === 408 || code === 480) return 'No answer.'
  if (code === 403) return 'You are not allowed to call that number.'
  return `The call did not go through. Try again. (code ${code ?? 'unknown'})`
}

function transferFailure(code: number | undefined): string {
  if (code === 404 || code === 484) return 'That extension does not exist. The caller is still with you.'
  if (code === 403) return 'You are not allowed to transfer calls there. The caller is still with you.'
  return `The transfer did not go through. The caller is still with you. (code ${code ?? 'unknown'})`
}

function mediaFailure(error: unknown, fallback: string): string {
  const name = error instanceof Error ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'The microphone is blocked. Allow it for this site in the browser, then try again.'
  if (name === 'NotFoundError') return 'No microphone was found. Connect one, then try again.'
  return fallback
}

function isLoopbackHost(host: string): boolean {
  if (host.toLowerCase() === 'localhost') return true
  return host === '127.0.0.1' || host === '[::1]' || host === '::1'
}
