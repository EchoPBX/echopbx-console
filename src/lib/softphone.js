import { Invitation, Inviter, Registerer, SessionState, UserAgent } from 'sip.js';
import * as Web from 'sip.js/lib/platform/web';
const MAX_RECONNECTION_ATTEMPTS = 3;
const RECONNECTION_DELAY_MS = 4000;
/** SIP signaling is WSS to EchoPBX. Browser credentials are held only in this object. */
export class EchoSoftphone {
    userAgent;
    registerer;
    session;
    inviter;
    invitation;
    callInfo;
    muted = false;
    shouldBeConnected = false;
    attemptingReconnection = false;
    reconnectionAttempt = 0;
    reconnectTimer;
    remoteAudio;
    onState;
    onCall;
    constructor(onState, onCall) {
        this.onState = onState;
        this.onCall = onCall;
    }
    async register(credentials, extension) {
        const signalingURL = new URL(credentials.websocketUrl);
        const localDevelopmentSocket = signalingURL.protocol === 'ws:'
            && window.location.protocol === 'http:'
            && isLoopbackHost(window.location.hostname)
            && isLoopbackHost(signalingURL.hostname);
        if (signalingURL.protocol !== 'wss:' && !localDevelopmentSocket) {
            throw new Error('Softphone signaling must use secure WSS');
        }
        const uri = UserAgent.makeURI(credentials.sipUri);
        if (!uri)
            throw new Error('Invalid SIP URI');
        this.onState('connecting');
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
        });
        this.userAgent = userAgent;
        this.shouldBeConnected = true;
        try {
            await userAgent.start();
        }
        catch (error) {
            this.shouldBeConnected = false;
            try {
                await userAgent.stop();
            }
            catch { /* start failed before a clean stop was possible */ }
            this.userAgent = undefined;
            this.onState('error', error instanceof Error ? error.message : 'Could not connect phone');
            throw error;
        }
        this.onState('registering');
        const registerer = new Registerer(userAgent);
        this.registerer = registerer;
        registerer.stateChange.addListener((state) => {
            if (state === 'Registered')
                this.onState('registered');
            if (state === 'Unregistered')
                this.onState('offline');
        });
        let registrationFailure = '';
        let resolveRegistration;
        let rejectRegistration;
        const registrationConfirmed = new Promise((resolve, reject) => {
            resolveRegistration = resolve;
            rejectRegistration = reject;
        });
        const registrationListener = (state) => {
            if (state === 'Registered')
                resolveRegistration();
            if (state === 'Unregistered' || state === 'Terminated') {
                // SIP.js transitions state before invoking the REGISTER request's
                // onReject delegate; defer so the actual status/reason can be included.
                queueMicrotask(() => rejectRegistration(new Error(registrationFailure || 'SIP registration was rejected')));
            }
        };
        registerer.stateChange.addListener(registrationListener);
        const registrationTimeout = setTimeout(() => rejectRegistration(new Error('SIP registration timed out. Check the phone connection and Asterisk logs.')), 15000);
        try {
            await registerer.register({
                requestDelegate: {
                    onReject: (response) => {
                        const code = response.message.statusCode;
                        const reason = response.message.reasonPhrase;
                        registrationFailure = `SIP registration rejected (${code})${reason ? `: ${reason}` : ''}`;
                    },
                },
            });
            if (registerer.state === 'Registered')
                resolveRegistration();
            await registrationConfirmed;
        }
        catch (error) {
            const message = error instanceof Error ? error.message : 'Could not register phone';
            await this.disconnect();
            this.onState('error', message);
            throw error;
        }
        finally {
            clearTimeout(registrationTimeout);
            registerer.stateChange.removeListener(registrationListener);
        }
    }
    async call(destination, from) {
        if (!this.userAgent || !this.registerer || this.registerer.state !== 'Registered')
            throw new Error('Phone is not registered');
        if (this.session && this.session.state !== SessionState.Terminated)
            throw new Error('A call is already active');
        const normalized = destination.trim().replace(/[\s()-]/g, '');
        if (!/^\+?[0-9*#]{2,32}$/.test(normalized))
            throw new Error('Enter a valid phone number or extension');
        const target = UserAgent.makeURI(`sip:${normalized}@${this.userAgent.configuration.uri?.host}`);
        if (!target)
            throw new Error('Could not create call destination');
        const inviter = new Inviter(this.userAgent, target, {
            sessionDescriptionHandlerOptions: { constraints: { audio: true, video: false } },
        });
        this.session = inviter;
        this.inviter = inviter;
        this.onState('calling');
        this.callInfo = { from, to: normalized, direction: 'outgoing', startedAt: null };
        this.onCall(this.callInfo);
        inviter.stateChange.addListener((state) => {
            if (state === SessionState.Established) {
                this.markCallEstablished();
                this.attachRemoteAudio(inviter);
                this.onState('in_call');
            }
            if (state === SessionState.Terminated) {
                this.clearSession();
            }
        });
        try {
            await inviter.invite({
                requestDelegate: {
                    onReject: (response) => {
                        const code = response.message.statusCode;
                        const reason = response.message.reasonPhrase;
                        const detail = reason ? `: ${reason}` : '';
                        // A rejected INVITE ends the call attempt, but does not normally
                        // unregister the phone. Keep the ready state and surface why it
                        // ended after the banner is cleared.
                        this.onState('registered', `Call rejected (${code})${detail}`);
                    },
                },
            });
        }
        catch (error) {
            // CANCEL/BYE can close the WebRTC peer connection while SIP.js is still
            // resolving the original INVITE promise. That late rejection belongs to
            // an already terminated call and must not overwrite the registered line
            // with a stale "Peer connection closed" error (or clear a newer call).
            if (this.session !== inviter || inviter.state === SessionState.Terminated)
                return;
            this.clearSession();
            this.onState('error', error instanceof Error ? error.message : 'Call failed');
            throw error;
        }
    }
    async answer() {
        const invitation = this.invitation;
        if (!invitation || invitation.state !== SessionState.Initial)
            throw new Error('There is no incoming call to answer');
        try {
            await invitation.accept({
                sessionDescriptionHandlerOptions: { constraints: { audio: true, video: false } },
            });
        }
        catch (error) {
            const message = error instanceof Error ? error.message : 'Could not answer call';
            const currentState = invitation.state;
            if (this.invitation === invitation && currentState !== SessionState.Terminated) {
                const state = currentState === SessionState.Initial
                    ? 'ringing'
                    : currentState === SessionState.Established ? 'in_call' : 'calling';
                this.onState(state, message);
            }
            throw error;
        }
    }
    async setMuted(muted) {
        const session = this.session;
        if (!session || session.state !== SessionState.Established)
            throw new Error('There is no connected call to mute');
        const handler = session.sessionDescriptionHandler;
        const senders = handler?.peerConnection?.getSenders().filter((sender) => sender.track?.kind === 'audio') ?? [];
        if (!senders.length)
            throw new Error('Microphone audio is not available');
        senders.forEach((sender) => { if (sender.track)
            sender.track.enabled = !muted; });
        this.muted = muted;
    }
    get isMuted() {
        return this.muted;
    }
    async hangup() {
        const session = this.session;
        if (!session)
            return;
        this.onState('ending');
        if (this.invitation && session.state === SessionState.Initial)
            await this.invitation.reject({ statusCode: 603, reasonPhrase: 'Decline' });
        else if (session.state === SessionState.Established)
            await session.bye();
        else if (this.inviter && (session.state === SessionState.Initial || session.state === SessionState.Establishing))
            await this.inviter.cancel();
    }
    async disconnect() {
        this.shouldBeConnected = false;
        this.attemptingReconnection = false;
        if (this.reconnectTimer)
            clearTimeout(this.reconnectTimer);
        this.reconnectTimer = undefined;
        const cleanupErrors = [];
        try {
            await this.hangup();
        }
        catch (error) {
            cleanupErrors.push(error);
        }
        const registerer = this.registerer;
        if (registerer?.state === 'Registered') {
            try {
                await registerer.unregister();
            }
            catch (error) {
                cleanupErrors.push(error);
            }
        }
        const userAgent = this.userAgent;
        if (userAgent) {
            try {
                await userAgent.stop();
            }
            catch (error) {
                cleanupErrors.push(error);
            }
        }
        this.registerer = undefined;
        this.userAgent = undefined;
        this.reconnectionAttempt = 0;
        this.clearSession();
        this.onState('offline', cleanupErrors.length ? 'Phone disconnected locally; signaling cleanup could not be confirmed.' : undefined);
    }
    handleTransportConnect() {
        if (!this.shouldBeConnected)
            return;
        if (this.reconnectTimer)
            clearTimeout(this.reconnectTimer);
        this.reconnectTimer = undefined;
        this.attemptingReconnection = false;
        this.reconnectionAttempt = 0;
        const registerer = this.registerer;
        if (!registerer)
            return;
        this.onState('registering');
        void registerer.register()
            .catch((error) => this.onState('error', error instanceof Error ? error.message : 'Could not restore phone registration'));
    }
    handleTransportDisconnect(error) {
        if (!this.shouldBeConnected)
            return;
        this.onState('reconnecting', error?.message || 'Phone connection interrupted');
        this.scheduleReconnection();
    }
    scheduleReconnection() {
        if (!this.shouldBeConnected || this.attemptingReconnection)
            return;
        const nextAttempt = this.reconnectionAttempt + 1;
        if (nextAttempt > MAX_RECONNECTION_ATTEMPTS) {
            this.onState('error', 'Phone connection was lost. Try placing the call again to reconnect.');
            return;
        }
        this.reconnectionAttempt = nextAttempt;
        this.attemptingReconnection = true;
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = undefined;
            const userAgent = this.userAgent;
            if (!this.shouldBeConnected || !userAgent) {
                this.attemptingReconnection = false;
                return;
            }
            void userAgent.reconnect()
                .then(() => { this.attemptingReconnection = false; })
                .catch((error) => {
                this.attemptingReconnection = false;
                if (this.reconnectionAttempt >= MAX_RECONNECTION_ATTEMPTS) {
                    this.onState('error', error instanceof Error ? error.message : 'Could not restore phone connection');
                    return;
                }
                this.scheduleReconnection();
            });
        }, nextAttempt === 1 ? 0 : RECONNECTION_DELAY_MS);
    }
    attachRemoteAudio(session) {
        const handler = session.sessionDescriptionHandler;
        const stream = handler?.remoteMediaStream;
        if (!stream)
            return;
        const audio = new Audio();
        audio.autoplay = true;
        audio.srcObject = stream;
        this.remoteAudio = audio;
        void audio.play().catch(() => this.onState('error', 'Allow audio playback to hear the call'));
    }
    receiveInvitation(invitation, extension) {
        if (this.session && this.session.state !== SessionState.Terminated) {
            void invitation.reject({ statusCode: 486, reasonPhrase: 'Busy Here' });
            return;
        }
        const from = invitation.remoteIdentity.uri.user || invitation.remoteIdentity.uri.toString();
        const to = invitation.localIdentity.uri.user || extension;
        this.session = invitation;
        this.invitation = invitation;
        this.inviter = undefined;
        this.callInfo = { from, to, direction: 'incoming', startedAt: null };
        this.onCall(this.callInfo);
        this.onState('ringing');
        invitation.stateChange.addListener((state) => {
            if (state === SessionState.Established) {
                this.markCallEstablished();
                this.attachRemoteAudio(invitation);
                this.onState('in_call');
            }
            if (state === SessionState.Terminated)
                this.clearSession();
        });
    }
    markCallEstablished() {
        if (!this.callInfo)
            return;
        this.callInfo = { ...this.callInfo, startedAt: Date.now() };
        this.onCall(this.callInfo);
    }
    clearSession() {
        this.session = undefined;
        this.inviter = undefined;
        this.invitation = undefined;
        this.callInfo = undefined;
        this.muted = false;
        this.onCall(null);
        this.onState(this.registerer?.state === 'Registered' ? 'registered' : 'offline');
        this.clearAudio();
    }
    clearAudio() {
        if (!this.remoteAudio)
            return;
        this.remoteAudio.pause();
        this.remoteAudio.srcObject = null;
        this.remoteAudio = undefined;
    }
}
function isLoopbackHost(host) {
    if (host.toLowerCase() === 'localhost')
        return true;
    return host === '127.0.0.1' || host === '[::1]' || host === '::1';
}
