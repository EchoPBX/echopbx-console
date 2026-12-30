import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { Phone } from 'lucide-react'
import { toast } from 'sonner'
import { AppBreadcrumb } from '@/components/app-breadcrumb'
import { AppSidebar } from '@/components/app-sidebar'
import { ActiveCallBanner } from '@/components/phone/active-call-banner'
import { playKeypadTone } from '@/components/phone/keypad'
import { PhonePanel } from '@/components/phone/phone-panel'
import { Badge } from '@/components/ui/badge'
import { hasSoftphone } from '@/lib/extensions'
import { forgetLine, lastLine, rememberLine } from '@/lib/last-line'
import { startRinging } from '@/lib/ringer'
import { storeCall, type CallAttempt } from '@/lib/call-log'
import { LoginPage } from '@/LoginPage'
import { AddressBookPage } from '@/pages/address-book-page'
import { CallDeskPage } from '@/pages/call-desk-page'
import { DialplanPage } from '@/pages/dialplan-page'
import { DialplanRoutePage } from '@/pages/dialplan-route-page'
import { ExtensionDetailRoute } from '@/pages/extension-detail-page'
import { ExtensionsPage } from '@/pages/extensions-page'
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
import { EchoSoftphone, type CallInfo, type PhoneState, type SoftphoneCredentials } from '@/lib/softphone'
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
  const [phoneStates, setPhoneStates] = useState<Record<string, PhoneState>>({})
  const [phoneMessages, setPhoneMessages] = useState<Record<string, string>>({})
  const [muted, setMuted] = useState(false)
  const [registeredExtensionIDs, setRegisteredExtensionIDs] = useState<string[]>([])
  const [selectedExtensionID, setSelectedExtensionID] = useState('')
  const [callExtensionID, setCallExtensionID] = useState('')
  const [sentTones, setSentTones] = useState('')
  const [dtmfError, setDtmfError] = useState('')
  const softphones = useRef(new Map<string, EchoSoftphone>())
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
  const selectedExtension = registeredExtensions.find(extension => extension.id === selectedExtensionID) ?? registeredExtensions[0]
  const phoneReady = registeredExtensions.length > 0
  const phoneState = selectedExtension ? phoneStates[selectedExtension.id] ?? 'offline' : 'offline'
  const phoneMessage = phoneMessages[callExtensionID || selectedExtension?.id || ''] ?? ''
  const callState = callExtensionID ? phoneStates[callExtensionID] ?? 'offline' : 'offline'

  useEffect(() => {
    let active = true
    const refresh = async () => {
      try {
        const response = await gatewayFetch('/v1/status')
        if (!response.ok) throw new Error(`Backend returned ${response.status}`)
        await response.json()
        if (active) setLoadState('online')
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
  const declined = useRef(false)
  const callAttempt = useRef<CallAttempt | null>(null)
  const recordCall = (attempt: CallAttempt) => storeCall(attempt).then(stored => {
    if (stored) void queryClient.invalidateQueries({ queryKey: ['myCalls'] })
  })
  useEffect(() => {
    if (call && callExtensionID) {
      const remoteNumber = call.direction === 'outgoing' ? call.to : call.from
      const key = `${callExtensionID}:${call.direction}:${remoteNumber}`
      if (!callAttempt.current || callAttempt.current.key !== key) {
        callAttempt.current = { key, extensionId: callExtensionID, tenantId: tenant?.id ?? '', direction: call.direction, remoteNumber, startedAt: new Date().toISOString(), established: false }
      }
      if (callState === 'in_call') callAttempt.current.established = true
      return
    }
    const finished = callAttempt.current
    callAttempt.current = null
    if (finished && finished.direction === 'incoming' && !finished.established && !declined.current) {
      toast.warning(`Missed call from ${finished.remoteNumber}`, { duration: Infinity, closeButton: true })
    }
    declined.current = false
    if (finished) void recordCall(finished)
  }, [call, callExtensionID, callState, queryClient, tenant?.id])
  const callNumber = (numberToCall: string) => {
    if (!selectedExtension || call) return
    setNumber(numberToCall)
    setPhoneOpen(true)
    void startCall(selectedExtension, numberToCall)
  }
  const appendDigit = (digit: string) => setNumber((current) => `${current}${digit}`.slice(0, 32))
  const getSoftphone = (extension: ExtensionItem) => {
    let client = softphones.current.get(extension.id)
    if (!client) {
      client = new EchoSoftphone(
        (state, message) => {
          setPhoneStates(current => ({ ...current, [extension.id]: state }))
          setPhoneMessages(current => ({ ...current, [extension.id]: message ?? '' }))
        },
        (activeCall) => {
          setCall(activeCall)
          setCallExtensionID(activeCall ? extension.id : '')
          if (!activeCall) setMuted(false)
        },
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
        throw new Error(detail || `Phone setup failed (${response.status})`)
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
      setPhoneMessages(current => ({ ...current, [extension.id]: error instanceof Error ? error.message : 'Could not register extension' }))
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
        throw new Error('Register this extension before placing a call.')
      }
      await softphones.current.get(extension.id)?.call(destination, extension.number)
    } catch (error) {
      setPhoneMessages(current => ({ ...current, [extension.id]: error instanceof Error ? error.message : 'Could not start call' }))
    }
  }
  const hangup = () => { if (callState === 'ringing') declined.current = true; void softphones.current.get(callExtensionID)?.hangup().catch((error) => setPhoneMessages(current => ({ ...current, [callExtensionID]: error instanceof Error ? error.message : 'Could not end call' }))) }
  const answer = () => { void softphones.current.get(callExtensionID)?.answer().catch((error) => setPhoneMessages(current => ({ ...current, [callExtensionID]: error instanceof Error ? error.message : 'Could not answer call' }))) }
  const toggleMute = () => { const next = !muted; void softphones.current.get(callExtensionID)?.setMuted(next).then(() => setMuted(next)).catch((error) => setPhoneMessages(current => ({ ...current, [callExtensionID]: error instanceof Error ? error.message : 'Could not change microphone' }))) }
  const sendDTMF = (tone: string) => softphones.current.get(callExtensionID)?.sendDTMF(tone) ?? Promise.reject(new Error('No active phone line'))
  const sendingTones = Boolean(call) && callState === 'in_call'
  const ringingFrom = call && callState === 'ringing' ? call.from : ''
  useEffect(() => {
    if (!ringingFrom) return
    const stop = startRinging()
    let notification: Notification | undefined
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
      try {
        notification = new Notification('Incoming call', { body: ringingFrom, tag: 'echopbx-call' })
        notification.onclick = () => { window.focus(); notification?.close() }
      } catch { /* some browsers only allow notifications from a service worker */ }
    }
    return () => { stop(); notification?.close() }
  }, [ringingFrom])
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
  // Digits reach the phone only while it is open.
  useEffect(() => {
    if (!phoneOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return
      const target = event.target
      if (target instanceof HTMLElement) {
        const tag = target.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return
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
  }, [phoneOpen, pressKey, sendingTones])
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
  const canCall = canPlaceCalls && !call && phoneState === 'registered' && !!selectedExtension
  const callBlocked = canCall ? '' : !canPlaceCalls ? 'Your role cannot place calls' : call ? 'Finish the current call first' : 'Register a line to call'
  const lineState = call ? 'In call' : phoneReady ? 'Ready' : 'Not registered'

  return (
    <TooltipProvider>
      <SidebarProvider defaultOpen={true}>
        <AppSidebar onLogout={signOut} callActive={call !== null} />
        {/* Room for the docked phone, so it covers nothing on wide screens. */}
        <SidebarInset className={`min-h-svh min-w-0 bg-background ${phoneOpen && canRegisterExtensions ? 'lg:pr-[390px]' : ''}`}>
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:shadow-md">Skip to content</a>
      <div className="min-h-svh px-5 pb-8 sm:px-8 lg:px-10">
        <header className="flex h-[68px] items-center justify-between border-b border-border">
          <div className="flex min-w-0 items-center gap-3 text-sm text-muted-foreground">
            <SidebarTrigger className="md:hidden" aria-label="Open navigation" />
            <AppBreadcrumb tenantName={tenant?.name} alert={ringingFrom ? `Incoming call from ${ringingFrom}` : ''} />
          </div>
          <div className="flex items-center gap-3">
            {loadState === 'offline' && <Badge role="status" variant="destructive">System unavailable</Badge>}
            {canRegisterExtensions && <Button variant="outline" size="sm" className="gap-2" aria-label={`Phone: ${lineState}`} aria-expanded={phoneOpen} onClick={() => setPhoneOpen(open => !open)}>
              <Phone /><span>Phone</span><span aria-hidden="true" className={`size-2 rounded-full ${call ? 'bg-signal-amber' : phoneReady ? 'bg-connected' : 'bg-muted-foreground/40'}`} />
            </Button>}
            {canRegisterExtensions && <PhonePanel
              open={phoneOpen}
              onOpenChange={setPhoneOpen}
              extensions={provisionedExtensions}
              registeredExtensionIDs={registeredExtensionIDs}
              selectedExtensionID={selectedExtension?.id ?? ''}
              onSelectExtension={setSelectedExtensionID}
              phoneStates={phoneStates}
              phoneMessages={phoneMessages}
              loading={assignedExtensionsQuery.isPending}
              error={assignedExtensionsQuery.error?.message ?? ''}
              onRegister={connectExtension}
              onUnregister={disconnectExtension}
              dock={{ number, setNumber, sentTones, onPressKey: pressKey, call, callState, muted, message: dtmfError || phoneMessage, canDial: canCall, onCall: callNumber, onAnswer: answer, onHangup: hangup, onToggleMute: toggleMute }}
            />}
          </div>
        </header>

        <div id="main-content" tabIndex={-1} className="outline-none">
        {call && <ActiveCallBanner call={call} state={callState} muted={muted} message={dtmfError || (callExtensionID ? phoneMessages[callExtensionID] ?? '' : '')} onAnswer={answer} onHangup={hangup} onToggleMute={toggleMute} />}

        <Routes>
          <Route path="/" element={<CallDeskPage canSeeCalls={canSeeCalls} canCall={canCall} callBlocked={callBlocked} onCall={callNumber}
            phone={canRegisterExtensions ? { lineState, line: selectedExtension ?? provisionedExtensions[0], registered: phoneReady, busy: ['connecting', 'registering', 'reconnecting'].includes(provisionedExtensions[0] ? phoneStates[provisionedExtensions[0].id] ?? '' : ''), error: provisionedExtensions[0] && !phoneReady ? phoneMessages[provisionedExtensions[0].id] ?? '' : '', onRegister: () => { const line = provisionedExtensions[0]; if (line) void connectExtension(line).catch(() => undefined) }, onOpen: () => setPhoneOpen(true) } : null} />} />
          <Route path="/users" element={allow(can('users.manage'), <UsersPage currentUserID={profile.id} />)} />
          <Route path="/users/:userID" element={allow(can('users.manage'), <UserDetailRoute viewerIsOwner={platformAdmin || me.role.trim().toLowerCase() === 'owner'} currentUserID={profile.id} />)} />
          <Route path="/extensions" element={allow(can('extensions.manage'), <ExtensionsPage key="internal" view="internal" />)} />
          <Route path="/extensions/:extensionID" element={allow(can('extensions.manage'), <ExtensionDetailRoute />)} />
          <Route path="/sip-trunks" element={allow(can('trunks.manage'), <ExtensionsPage key="trunks" view="trunks" />)} />
          <Route path="/tenant-links" element={allow(can('extensions.manage'), <TenantLinksPage />)} />
          <Route path="/dialplan" element={allow(can('dialplans.manage'), <DialplanPage />)} />
          <Route path="/dialplan/:context" element={allow(can('dialplans.manage'), <DialplanPage />)} />
          <Route path="/dialplan/:context/:extension" element={allow(can('dialplans.manage'), <DialplanRoutePage />)} />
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
