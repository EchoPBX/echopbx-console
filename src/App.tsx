import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { Phone, PhoneCall, X } from 'lucide-react'
import { toast } from 'sonner'
import { AppBreadcrumb } from '@/components/app-breadcrumb'
import { AppSidebar } from '@/components/app-sidebar'
import { ActiveCallBanner } from '@/components/phone/active-call-banner'
import { playKeypadTone } from '@/components/phone/keypad'
import { PhonePanel } from '@/components/phone/phone-panel'
import type { CallControls } from '@/components/phone/transfer-form'
import { Badge } from '@/components/ui/badge'
import { hasSoftphone } from '@/lib/extensions'
import { forgetLine, lastLine, rememberLine } from '@/lib/last-line'
import { soundBlocked, startRingback, startRinging, unlockSound } from '@/lib/ringer'
import { callLabel, callPeer, lineStatus, partyLabel } from '@/lib/desk'
import { useContacts } from '@/hooks/use-contacts'
import { callLength } from '@/components/calls/call-history'
import { storeCall, type CallAttempt } from '@/lib/call-log'
import { LoginPage } from '@/LoginPage'
import { AddressBookPage } from '@/pages/address-book-page'
import { CallDeskPage } from '@/pages/call-desk-page'
import { CallFlowRoute } from '@/pages/call-flow-page'
import { CallFlowsPage } from '@/pages/call-flows-page'
import { ExtensionDetailRoute } from '@/pages/extension-detail-page'
import { ExtensionsPage } from '@/pages/extensions-page'
import { OutsideLinesPage } from '@/pages/outside-lines-page'
import { QueueRoute } from '@/pages/queue-page'
import { QueuesPage } from '@/pages/queues-page'
import { HistoryPage } from '@/pages/history-page'
import { InviteAcceptPage } from '@/pages/invite-accept-page'
import { NoTenantPage } from '@/pages/no-tenant'
import { PlatformTenantPage } from '@/pages/platform-tenant-page'
import { PlatformTenantsPage } from '@/pages/platform-tenants-page'
import { PlatformUsersPage } from '@/pages/platform-users-page'
import { RolesPage } from '@/pages/roles-page'
import { RouteScreen } from '@/pages/route-screen'
import { SelectTenantPage } from '@/pages/select-tenant-page'
import { SystemStatePage } from '@/pages/system-state-page'
import { TenantLinksPage } from '@/pages/tenant-links-page'
import { UserDetailRoute } from '@/pages/user-detail-page'
import { UsersPage } from '@/pages/users-page'
import { gatewayFetch } from '@/services/gateway'
import { dropTenantData, landingPath, sessionQuery, tenantSocketURL, useActiveTenantId, useSession } from '@/lib/session'
import { changeTenant, forgetStoredTenant, getActiveTenant, onBeforeTenantChange } from '@/lib/tenant-store'
import { pendingInvite } from '@/lib/invites'
import { isPlatformPath } from '@/lib/navigation'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Toaster } from '@/components/ui/sonner'
import { EchoSoftphone, normalizeDialNumber, type CallInfo, type CallOutcome, type LineState, type SoftphoneCredentials } from '@/lib/softphone'
import type { ExtensionItem, LoadState } from '@/types'
import { useQuery, useQueryClient } from '@tanstack/react-query'

function PageSkeleton() {
  return <div role="status" aria-label="Loading" className="mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-4 p-8">
    <Skeleton className="h-8 w-48" /><Skeleton className="h-4 w-72" /><Skeleton className="h-64 w-full" />
  </div>
}

// Keyed by tenant: switching discards every page's state and registered phone.
// The invite page needs no session, so it is answered before the console's sign-in checks.
function App() {
  const location = useLocation()
  const tenantKey = useActiveTenantId() ?? 'none'
  if (location.pathname.startsWith('/invite/')) return <InviteAcceptPage />
  return <Console key={tenantKey} />
}

function Console() {
  const location = useLocation()
  const session = useSession()
  const { me, tenant, can, platformAdmin, profile } = session
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [number, setNumber] = useState('')
  const [phoneOpen, setPhoneOpen] = useState(false)
  const [call, setCall] = useState<CallInfo | null>(null)
  const [phoneStates, setPhoneStates] = useState<Record<string, LineState>>({})
  const [phoneMessages, setPhoneMessages] = useState<Record<string, string>>({})
  const [muted, setMuted] = useState(false)
  const [registeredExtensionIDs, setRegisteredExtensionIDs] = useState<string[]>([])
  const [selectedExtensionID, setSelectedExtensionID] = useState('')
  const [callExtensionID, setCallExtensionID] = useState('')
  const [sentTones, setSentTones] = useState('')
  const [dtmfError, setDtmfError] = useState('')
  const [ended, setEnded] = useState<{ number: string; title: string; extensionId: string } | null>(null)
  const [ringingBlocked, setRingingBlocked] = useState(false)
  const [transferOpen, setTransferOpen] = useState(false)
  const [degraded, setDegraded] = useState(false)
  const softphones = useRef(new Map<string, EchoSoftphone>())
  const activeLine = useRef('')
  const lastOutcome = useRef<CallOutcome | undefined>(undefined)
  const missedToasts = useRef<(string | number)[]>([])
  const disposed = useRef(false)
  const assignedExtensionsQuery = useQuery({
    queryKey: ['myExtensions'],
    enabled: tenant !== null,
    queryFn: async () => {
      const response = await gatewayFetch('/v1/me/extensions')
      if (!response.ok) throw new Error('Could not load your assigned extensions.')
      return response.json() as Promise<ExtensionItem[]>
    },
  })
  const assignedExtensions = assignedExtensionsQuery.data ?? []
  const provisionedExtensions = useMemo(
    () => assignedExtensions.filter(extension => extension.provisioningState !== 'pending' && extension.provisioningState !== 'error' && hasSoftphone(extension)),
    [assignedExtensions],
  )
  const registeredExtensions = assignedExtensions.filter(extension => registeredExtensionIDs.includes(extension.id))
  const remembered = tenant ? lastLine(tenant.id, profile.id) : ''
  // One line speaks for the desk: the one picked, else the one used last time.
  const deskLine = provisionedExtensions.find(extension => extension.id === selectedExtensionID)
    ?? provisionedExtensions.find(extension => extension.id === remembered)
    ?? registeredExtensions[0]
    ?? provisionedExtensions[0]
  const deskState: LineState = deskLine ? phoneStates[deskLine.id] ?? 'offline' : 'offline'
  const phoneMessage = phoneMessages[callExtensionID || deskLine?.id || ''] ?? ''

  useEffect(() => {
    let active = true
    const refresh = async () => {
      try {
        const response = await gatewayFetch('/v1/status')
        if (!response.ok) throw new Error(`Backend returned ${response.status}`)
        const status = await response.json() as { state?: string }
        if (active) {
          setLoadState('online')
          setDegraded(status.state === 'degraded')
        }
      } catch {
        if (active) {
          setLoadState('offline')
        }
      }
    }
    void refresh()
    const timer = window.setInterval(refresh, 3000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [])

  const canRegisterExtensions = can('calls.register_extension')
  const canPlaceCalls = can('calls.make_call')
  const canSeeCalls = canPlaceCalls || canRegisterExtensions || can('calls.history.view')
  const queryClient = useQueryClient()
  const callAttempt = useRef<CallAttempt | null>(null)
  const recordCall = (attempt: CallAttempt) => storeCall(attempt).then(stored => {
    if (stored) void queryClient.invalidateQueries({ queryKey: ['myCalls'] })
  })
  const contactsQuery = useContacts(undefined, tenant !== null && canSeeCalls)
  const contacts = contactsQuery.data ?? []
  const callNumberRef = useRef<(number: string) => void>(() => undefined)
  const dismissMissed = () => { missedToasts.current.splice(0).forEach(id => toast.dismiss(id)) }
  useEffect(() => { if (location.pathname === '/history') dismissMissed() }, [location.pathname])
  useEffect(() => {
    if (call && callExtensionID) {
      const remoteNumber = callPeer(call)
      const key = `${callExtensionID}:${call.direction}:${remoteNumber}`
      if (!callAttempt.current || callAttempt.current.key !== key) {
        callAttempt.current = { key, extensionId: callExtensionID, tenantId: tenant?.id ?? '', direction: call.direction, remoteNumber, startedAt: new Date().toISOString(), outcome: call.direction === 'incoming' ? 'missed' : 'no_answer' }
        setEnded(null)
      }
      if (call.startedAt !== null) {
        callAttempt.current.outcome = 'answered'
        callAttempt.current.startedAt = new Date(call.startedAt).toISOString()
        setNumber('')
      }
      callAttempt.current.transferredTo = call.transferredTo
      return
    }
    const finished = callAttempt.current
    callAttempt.current = null
    if (!finished) return
    finished.outcome = lastOutcome.current ?? finished.outcome
    const who = partyLabel(finished.remoteNumber, contacts)
    if (finished.direction === 'incoming' && finished.outcome === 'missed') {
      const callable = finished.remoteNumber !== 'anonymous' && canPlaceCalls
      missedToasts.current.push(toast.warning(`Missed call from ${who}`, { duration: Infinity, closeButton: true, ...(callable ? { action: { label: 'Call back', onClick: () => callNumberRef.current(finished.remoteNumber) } } : {}) }))
    } else if (finished.outcome !== 'elsewhere') {
      const title = finished.transferredTo ? `Transferred ${who} to ${partyLabel(finished.transferredTo, contacts)}`
        : finished.outcome === 'answered' ? `Call ended · ${callLength(finished.startedAt, new Date().toISOString())} · ${who}`
        : finished.outcome === 'declined' ? `Call declined · ${who}`
        : finished.outcome === 'failed' ? `Call failed · ${who}` : `No answer · ${who}`
      setEnded({ number: finished.remoteNumber, title, extensionId: finished.extensionId })
    }
    void recordCall(finished)
  }, [call, callExtensionID, queryClient, tenant?.id])
  // A failed call stays on screen with its reason; the others clear themselves.
  useEffect(() => {
    if (!ended || phoneMessages[ended.extensionId]) return
    const timer = window.setTimeout(() => setEnded(null), 10_000)
    return () => window.clearTimeout(timer)
  }, [ended, phoneMessages])
  const callNumber = (numberToCall: string) => {
    if (!deskLine || call || deskState !== 'registered') return
    setEnded(null)
    setPhoneOpen(true)
    void startCall(deskLine, numberToCall)
  }
  callNumberRef.current = callNumber
  const appendDigit = (digit: string) => setNumber((current) => `${/\p{L}/u.test(current) ? '' : current}${digit}`.slice(0, 32))
  const getSoftphone = (extension: ExtensionItem) => {
    let client = softphones.current.get(extension.id)
    if (!client) {
      client = new EchoSoftphone(
        (state, message) => {
          setPhoneStates(current => ({ ...current, [extension.id]: state }))
          setPhoneMessages(current => ({ ...current, [extension.id]: message ?? '' }))
        },
        (activeCall, outcome) => {
          activeLine.current = activeCall ? extension.id : ''
          lastOutcome.current = outcome
          setCall(activeCall)
          setCallExtensionID(activeCall ? extension.id : '')
          if (!activeCall) setMuted(false)
        },
        // One call at a time across every line: a second one would hide the first.
        () => activeLine.current !== '' && activeLine.current !== extension.id,
      )
      softphones.current.set(extension.id, client)
    }
    return client
  }
  const connectExtension = async (extension: ExtensionItem) => {
    setPhoneMessages(current => ({ ...current, [extension.id]: '' }))
    try {
      if (registeredExtensionIDs.includes(extension.id) && phoneStates[extension.id] === 'registered') return
      const response = await gatewayFetch(`/v1/me/extensions/${extension.id}/softphone`)
      if (!response.ok) {
        const detail = (await response.text()).trim()
        throw new Error(detail || `The phone could not be set up. Try again. (code ${response.status})`)
      }
      const credentials = await response.json() as SoftphoneCredentials
      // The tenant may have changed while we were waiting.
      const tenantId = tenant?.id
      const left = () => disposed.current || getActiveTenant() !== tenantId
      if (!tenantId || left()) return
      const client = getSoftphone(extension)
      await client.register({ ...credentials, websocketUrl: tenantSocketURL(credentials.websocketUrl, tenantId) }, extension.number)
      if (left()) { await client.disconnect(); return }
      setRegisteredExtensionIDs(current => current.includes(extension.id) ? current : [...current, extension.id])
      setSelectedExtensionID(extension.id)
      rememberLine(tenantId, profile.id, extension.id)
    } catch (error) {
      setRegisteredExtensionIDs(current => current.filter(id => id !== extension.id))
      setPhoneMessages(current => ({ ...current, [extension.id]: error instanceof Error ? error.message : 'Could not connect the line' }))
      throw error
    }
  }
  const disconnectExtension = async (extension: ExtensionItem) => {
    await softphones.current.get(extension.id)?.disconnect()
    softphones.current.delete(extension.id)
    if (tenant && lastLine(tenant.id, profile.id) === extension.id) forgetLine(tenant.id, profile.id)
    setRegisteredExtensionIDs(current => current.filter(id => id !== extension.id))
    setPhoneStates(current => ({ ...current, [extension.id]: 'offline' }))
    setPhoneMessages(current => ({ ...current, [extension.id]: '' }))
    if (selectedExtensionID === extension.id) {
      setSelectedExtensionID(registeredExtensions.find(item => item.id !== extension.id)?.id ?? '')
    }
  }
  const startCall = async (extension: ExtensionItem, destination: string) => {
    setPhoneMessages(current => ({ ...current, [extension.id]: '' }))
    try {
      if (!registeredExtensionIDs.includes(extension.id) || phoneStates[extension.id] !== 'registered') {
        throw new Error('Connect your line before calling.')
      }
      await softphones.current.get(extension.id)?.call(destination, extension.number)
    } catch (error) {
      setPhoneMessages(current => ({ ...current, [extension.id]: error instanceof Error ? error.message : 'Could not start call' }))
    }
  }
  const reportOnLine = (fallback: string) => (error: unknown) => setPhoneMessages(current => ({ ...current, [callExtensionID]: error instanceof Error ? error.message : fallback }))
  const hangup = () => { void softphones.current.get(callExtensionID)?.hangup().catch(reportOnLine('Could not end the call')) }
  const answer = () => { void softphones.current.get(callExtensionID)?.answer().catch(reportOnLine('Could not answer the call')) }
  const enableSound = () => { void softphones.current.get(callExtensionID)?.enableSound().catch(reportOnLine('The sound is still blocked. Check the browser settings for this site.')) }
  const toggleMute = () => { const next = !muted; void softphones.current.get(callExtensionID)?.setMuted(next).then(() => setMuted(next)).catch(reportOnLine('Could not change the microphone')) }
  const toggleHold = () => {
    if (!call || call.phase !== 'active') return
    setPhoneMessages(current => ({ ...current, [callExtensionID]: '' }))
    void softphones.current.get(callExtensionID)?.setHeld(!call.held).catch(reportOnLine('Could not change the hold'))
  }
  const transfer = (destination: string) => {
    if (!call) return
    const own = assignedExtensions.find(extension => extension.id === callExtensionID)?.number
    const refusal = destination === own ? 'That is your own extension.' : destination === callPeer(call) ? 'That is the person you are talking to.' : ''
    setPhoneMessages(current => ({ ...current, [callExtensionID]: refusal }))
    if (!refusal) void softphones.current.get(callExtensionID)?.transfer(destination).catch(reportOnLine('Could not transfer the call'))
  }
  const controls: CallControls = { canTransfer: canPlaceCalls, onToggleHold: toggleHold, transferOpen, setTransferOpen, onTransfer: transfer, contacts }
  useEffect(() => { if (!call) setTransferOpen(false) }, [call])
  const sendDTMF = (tone: string) => softphones.current.get(callExtensionID)?.sendDTMF(tone) ?? Promise.reject(new Error('No active phone line'))
  const sendingTones = call?.phase === 'active'
  const incoming = call?.phase === 'incoming'
  const party = call ? partyLabel(callPeer(call), contacts) : ''
  const ringingFrom = incoming ? party : ''
  const ringingOut = call?.phase === 'ringing'
  useEffect(() => ringingOut ? startRingback() : undefined, [ringingOut])
  useEffect(() => {
    if (!incoming) return
    return startRinging()
  }, [incoming])
  useEffect(() => {
    if (!ringingFrom || typeof Notification === 'undefined' || Notification.permission !== 'granted' || !document.hidden) return
    let notification: Notification | undefined
    try {
      notification = new Notification('Incoming call', { body: ringingFrom, tag: 'echopbx-call' })
      notification.onclick = () => { window.focus(); notification?.close() }
    } catch { /* some browsers only allow notifications from a service worker */ }
    return () => notification?.close()
  }, [ringingFrom])
  // Closing or reloading the page drops the call, so the browser asks first.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (activeLine.current && !signingOut.current) event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])
  useEffect(() => {
    if (deskState !== 'registered') return
    const check = () => setRingingBlocked(soundBlocked())
    check()
    const timer = window.setInterval(check, 1000)
    return () => window.clearInterval(timer)
  }, [deskState])
  // Register the line used last time, so calls arrive again after a reload.
  const restored = useRef(false)
  useEffect(() => {
    if (restored.current || !canRegisterExtensions || !tenant || !assignedExtensionsQuery.data) return
    restored.current = true
    const id = lastLine(tenant.id, profile.id)
    const extension = provisionedExtensions.find(item => item.id === id)
    if (extension) void connectExtension(extension).catch(() => undefined)
  }, [assignedExtensionsQuery.data, canRegisterExtensions, tenant?.id])
  const pressKey = (digit: string) => {
    if (!sendingTones) {
      appendDigit(digit)
      return
    }
    if (call?.held) return
    setDtmfError('')
    setSentTones(current => `${current}${digit}`.slice(-16))
    playKeypadTone(digit)
    void sendDTMF(digit).catch(error => setDtmfError(error instanceof Error ? error.message : 'Could not send DTMF'))
  }
  useEffect(() => {
    if (sendingTones) {
      setPhoneOpen(true)
      return
    }
    setSentTones('')
    setDtmfError('')
  }, [sendingTones])
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.repeat) return
      const target = event.target instanceof HTMLElement ? event.target : null
      // A dialog or menu in front of the page keeps its own keys.
      if (document.querySelector('[role="alertdialog"], [role="menu"], [role="dialog"]:not([data-phone-panel])')) return
      if (event.altKey) {
        if (!event.shiftKey || !call) return
        if (event.code === 'KeyA' && incoming) answer()
        else if (event.code === 'KeyH') hangup()
        else if (event.code === 'KeyM' && sendingTones) toggleMute()
        else if (event.code === 'KeyP' && sendingTones && canPlaceCalls) toggleHold()
        else if (event.code === 'KeyT' && sendingTones && canPlaceCalls) setTransferOpen(true)
        else return
        event.preventDefault()
        return
      }
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return
      if (event.key === '/') {
        const dialer = document.getElementById(phoneOpen ? 'dial-number' : 'desk-number')
        if (dialer) { event.preventDefault(); dialer.focus() }
        return
      }
      // Digits reach the phone only while it is open.
      if (!phoneOpen) return
      if (event.key === 'Enter' && !call && tag !== 'BUTTON' && tag !== 'A' && tag !== 'SUMMARY') {
        const destination = normalizeDialNumber(number)
        if (destination) { event.preventDefault(); callNumber(destination) }
        return
      }
      if (event.key === 'Backspace') {
        if (sendingTones) return
        event.preventDefault()
        setNumber(current => current.slice(0, -1))
        return
      }
      if (!/^[0-9*#]$/.test(event.key)) return
      event.preventDefault()
      pressKey(event.key)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })
  const disconnectAll = () => {
    const clients = [...softphones.current.values()]
    softphones.current.clear()
    return Promise.allSettled(clients.map(client => client.disconnect()))
  }
  // Ends every line, then records the call that ended with them. The page or the
  // tenant may be gone before React renders again, so the effect cannot be relied on.
  const endLines = async () => {
    await disconnectAll()
    const attempt = callAttempt.current
    callAttempt.current = null
    if (attempt) await recordCall(attempt)
  }
  const signingOut = useRef(false)
  const signOut = () => {
    if (signingOut.current) return
    signingOut.current = true
    // Not changeTenant(null): that renders a fresh console, which would load the
    // session again and register the last line while the page is still leaving.
    forgetStoredTenant()
    // Logout must not be held hostage by a slow SIP unregister/network timeout.
    const limit = new Promise(resolve => window.setTimeout(resolve, 1500))
    // A top-level same-origin navigation is more reliable across browsers than
    // submitting a dynamically-created form, and lets the Gateway redirect to Keycloak.
    void Promise.race([endLines(), limit]).finally(() => window.location.assign('/v1/auth/logout'))
  }

  useEffect(() => {
    disposed.current = false
    const unsubscribe = onBeforeTenantChange(endLines)
    return () => {
      disposed.current = true
      unsubscribe()
      void endLines()
    }
  }, [])

  const onLoginSuccess = async () => {
    await changeTenant(null)
    dropTenantData(queryClient)
    await queryClient.fetchQuery({ ...sessionQuery, staleTime: 0 })
  }

  if (session.isPending) return <PageSkeleton />
  // Signed in while accepting an invite: finish that before anything else.
  const invite = pendingInvite()
  if (me && invite) return <Navigate to={`/invite/${encodeURIComponent(invite)}`} replace />
  if (location.pathname === '/login') {
    return me ? <Navigate to={landingPath(me)} replace /> : <LoginPage onLoginSuccess={onLoginSuccess} />
  }
  if (session.error) return <div role="alert" className="grid min-h-svh place-content-center justify-items-center gap-4 p-6 text-sm">
    <p>{session.error.message}</p><Button variant="outline" onClick={session.retry}>Try again</Button>
  </div>
  if (!me) return <Navigate to="/login" replace />

  const landing = landingPath(me)
  if (location.pathname === '/no-tenant') {
    return landing === '/no-tenant' ? <NoTenantPage onLogout={signOut} /> : <Navigate to={landing} replace />
  }
  if (location.pathname === '/select-tenant') {
    return landing === '/no-tenant' ? <Navigate to={landing} replace /> : <SelectTenantPage onLogout={signOut} />
  }
  const platform = isPlatformPath(location.pathname)
  if (platform && !platformAdmin) return <Navigate to="/" replace />
  // A single membership is normally inferred by the gateway; if not, offer the choice.
  if (!platform && !tenant) return <Navigate to={landing === '/' ? '/select-tenant' : landing} replace />

  const allow = (allowed: boolean, page: React.ReactNode) => allowed ? page : <Navigate to="/" replace />
  const canCall = canPlaceCalls && !call && deskState === 'registered'
  const callBlocked = canCall ? '' : !canPlaceCalls ? 'Your role cannot place calls' : call ? 'Finish the current call first'
    : !canRegisterExtensions ? 'Your role cannot connect the web phone' : !deskLine ? 'No line is ready for you' : 'Connect your line to call'
  const status = lineStatus(deskState)
  const lineState = call ? callLabel(call) : status
  const tone = call ? (incoming ? 'ringing' : 'busy') : deskState === 'registered' ? 'ready' : deskState === 'error' || deskState === 'reconnecting' ? 'down' : 'idle'
  const dot = { ready: 'bg-connected', busy: 'bg-connected', ringing: 'bg-signal-amber', down: 'bg-fault', idle: 'bg-muted-foreground/40' }[tone]
  const noLine = deskLine ? '' : assignedExtensionsQuery.isPending ? 'loading' : assignedExtensionsQuery.error ? 'failed'
    : assignedExtensions.length === 0 ? 'unassigned' : assignedExtensions.some(hasSoftphone) ? 'pending' : 'no-web-phone'
  const bannerMessage = dtmfError || (callExtensionID ? phoneMessages[callExtensionID] ?? '' : '')

  return (
    <TooltipProvider>
      <SidebarProvider defaultOpen={true}>
        <AppSidebar onLogout={signOut} callActive={call !== null} />
        {/* Room for the docked phone, so it covers nothing on wide screens. */}
        <SidebarInset className={`min-h-svh min-w-0 bg-background ${phoneOpen && canRegisterExtensions ? 'xl:pr-[390px]' : ''}`}>
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:shadow-md">Skip to content</a>
      <div className="min-h-svh px-5 pb-8 sm:px-8 lg:px-10">
        <header className="flex h-[68px] items-center justify-between border-b border-border">
          <div className="flex min-w-0 items-center gap-3 text-sm text-muted-foreground">
            <SidebarTrigger className="md:hidden" aria-label="Open navigation" />
            <AppBreadcrumb tenantName={tenant?.name} alert={ringingFrom ? `Incoming call from ${ringingFrom}` : ''} />
          </div>
          <div className="flex items-center gap-3">
            {loadState === 'offline' && <Badge role="status" variant="destructive" className="h-auto whitespace-normal">Server unreachable. Calls may not be saved.</Badge>}
            {canRegisterExtensions && <Button variant="outline" size="sm" className="gap-2" aria-label={`Phone: ${lineState}`} aria-expanded={phoneOpen} onClick={() => setPhoneOpen(open => !open)}>
              <Phone /><span>Phone</span><span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />
            </Button>}
            {canRegisterExtensions && <PhonePanel
              open={phoneOpen}
              onOpenChange={setPhoneOpen}
              extensions={provisionedExtensions}
              registeredExtensionIDs={registeredExtensionIDs}
              selectedExtensionID={deskLine?.id ?? ''}
              onSelectExtension={setSelectedExtensionID}
              phoneStates={phoneStates}
              phoneMessages={phoneMessages}
              loading={assignedExtensionsQuery.isPending}
              error={assignedExtensionsQuery.error?.message ?? ''}
              onRegister={connectExtension}
              onUnregister={disconnectExtension}
              dock={{ number, setNumber, sentTones, onPressKey: pressKey, call, party, muted, message: dtmfError || phoneMessage, canDial: canCall, dialBlocked: callBlocked, controls, onEnableSound: enableSound, onCall: callNumber, onAnswer: answer, onHangup: hangup, onToggleMute: toggleMute }}
            />}
          </div>
        </header>

        <div id="main-content" tabIndex={-1} className="outline-none">
        {/* Always mounted, so screen readers announce the call when it arrives. */}
        <p className="sr-only" aria-live="assertive">{ringingFrom ? `Incoming call from ${ringingFrom}. Alt Shift A answers.` : call ? callLabel(call) : ''}</p>
        {/* While the phone panel is open it holds these controls. */}
        {call && !(phoneOpen && canRegisterExtensions) && <ActiveCallBanner call={call} party={party} muted={muted} message={bannerMessage} onAnswer={answer} onHangup={hangup} onToggleMute={toggleMute} onEnableSound={enableSound} controls={controls} />}
        {!call && ended && <section aria-label="Last call" className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-border px-4 py-3 text-sm">
          <p role="status" className="min-w-0 flex-1 font-medium">{ended.title}
            {phoneMessages[ended.extensionId] && <span className="block font-normal text-fault">{phoneMessages[ended.extensionId]}</span>}
          </p>
          {canCall && ended.number !== 'anonymous' && <Button size="sm" variant="outline" onClick={() => callNumber(ended.number)}><PhoneCall />Call again</Button>}
          <Button size="icon" variant="ghost" aria-label="Dismiss" onClick={() => setEnded(null)}><X /></Button>
        </section>}

        <Routes>
          <Route path="/" element={<CallDeskPage userName={profile.name.split(' ')[0]} system={loadState === 'loading' ? 'checking' : loadState === 'offline' ? 'down' : degraded ? 'degraded' : 'ok'} canOpenAddressBook={canPlaceCalls} canSeeCalls={canSeeCalls} canCall={canCall} callBlocked={callBlocked} onCall={callNumber} number={number} setNumber={setNumber} contacts={contacts} onSeenMissed={dismissMissed}
            phone={canRegisterExtensions ? {
              status: lineState,
              headline: call ? (incoming ? 'Someone is calling you' : 'You’re on a call')
                : { Ready: 'Ready when you are.', Connecting: 'Connecting your phone…', Reconnecting: 'Getting you back online…', Disconnected: 'Your phone lost its connection', 'Not connected': 'Connect your phone to start' }[status],
              tone,
              line: deskLine,
              lines: provisionedExtensions,
              onSelectLine: setSelectedExtensionID,
              noLine,
              onRetry: () => void assignedExtensionsQuery.refetch(),
              // While a call or its summary is on screen, the message is shown there.
              message: call || ended ? '' : deskLine ? phoneMessages[deskLine.id] ?? '' : '',
              ready: deskState === 'registered',
              connecting: deskState === 'connecting' || deskState === 'registering' || deskState === 'reconnecting',
              lost: deskState === 'error',
              onConnect: () => { if (deskLine) void connectExtension(deskLine).catch(() => undefined) },
              onOpen: () => setPhoneOpen(true),
              panelOpen: phoneOpen,
              soundBlocked: ringingBlocked,
              onUnlockSound: () => void unlockSound().then(() => setRingingBlocked(soundBlocked())),
            } : null} />} />
          <Route path="/users" element={allow(can('users.manage'), <UsersPage currentUserID={profile.id} />)} />
          <Route path="/users/:userID" element={allow(can('users.manage'), <UserDetailRoute viewerIsOwner={platformAdmin || me.role.trim().toLowerCase() === 'owner'} currentUserID={profile.id} />)} />
          <Route path="/extensions" element={allow(can('extensions.manage'), <ExtensionsPage />)} />
          <Route path="/extensions/:extensionID" element={allow(can('extensions.manage'), <ExtensionDetailRoute />)} />
          <Route path="/outside-lines" element={allow(can('trunks.manage'), <OutsideLinesPage />)} />
          <Route path="/sip-trunks" element={<Navigate to="/outside-lines" replace />} />
          <Route path="/tenant-links" element={allow(can('extensions.manage'), <TenantLinksPage />)} />
          <Route path="/call-flows" element={allow(can('dialplans.manage'), <CallFlowsPage />)} />
          <Route path="/call-flows/:flowID" element={allow(can('dialplans.manage'), <CallFlowRoute />)} />
          <Route path="/queues" element={allow(can('queues.manage'), <QueuesPage />)} />
          <Route path="/queues/:queueID" element={allow(can('queues.manage'), <QueueRoute />)} />
          <Route path="/dialplan/*" element={<Navigate to="/call-flows" replace />} />
          <Route path="/address-book" element={allow(canPlaceCalls, <AddressBookPage canCall={canCall} callBlocked={callBlocked} onCall={callNumber} />)} />
          <Route path="/history" element={allow(canSeeCalls, <HistoryPage canCall={canCall} callBlocked={callBlocked} onCall={callNumber} />)} />
          <Route path="/settings/roles" element={allow(can('system.roles.manage'), <RolesPage />)} />
          <Route path="/settings/state" element={<Navigate to="/platform/system-state" replace />} />
          {/* Platform pages; the guard above admits platform admins only. */}
          <Route path="/platform" element={<Navigate to="/platform/tenants" replace />} />
          <Route path="/platform/tenants" element={<PlatformTenantsPage />} />
          <Route path="/platform/tenants/:tenantID" element={<PlatformTenantPage />} />
          <Route path="/platform/users" element={<PlatformUsersPage />} />
          <Route path="/platform/system-state" element={<SystemStatePage />} />
          <Route path="*" element={<RouteScreen />} />
        </Routes>
        </div>
      </div>
        </SidebarInset>
      <Toaster position="bottom-right" />
      </SidebarProvider>
    </TooltipProvider>
  )
}

export default App
