import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { AudioLines, LogOut, Phone } from 'lucide-react'
import { AppBreadcrumb } from '@/components/app-breadcrumb'
import { AppSidebar } from '@/components/app-sidebar'
import { ActiveCallBanner } from '@/components/phone/active-call-banner'
import { playKeypadTone } from '@/components/phone/keypad'
import { PhoneDock } from '@/components/phone/phone-dock'
import { VoiceDialog } from '@/components/phone/voice-dialog'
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
import { UserDetailRoute } from '@/pages/user-detail-page'
import { UsersPage } from '@/pages/users-page'
import { gatewayFetch, tenantHeader } from '@/services/gateway'
import { dropTenantData, landingPath, sessionQuery, tenantSocketURL, useActiveTenantId, useSession } from '@/lib/session'
import { changeTenant, getActiveTenant, onBeforeTenantChange } from '@/lib/tenant-store'
import { pendingInvite } from '@/lib/invites'
import { isPlatformPath } from '@/lib/navigation'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { EchoSoftphone, type CallInfo, type PhoneState, type SoftphoneCredentials } from '@/lib/softphone'
import type { CallRecordItem, ExtensionItem, LoadState } from '@/types'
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
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const [number, setNumber] = useState('')
  const [phoneOpen, setPhoneOpen] = useState(false)
  const [voiceOpen, setVoiceOpen] = useState(false)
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
    () => assignedExtensions.filter(extension => extension.provisioningState !== 'pending' && extension.provisioningState !== 'error'),
    [assignedExtensions],
  )
  const registeredExtensions = assignedExtensions.filter(extension => registeredExtensionIDs.includes(extension.id))
  const selectedExtension = registeredExtensions.find(extension => extension.id === selectedExtensionID) ?? registeredExtensions[0]
  const phoneReady = registeredExtensions.length > 0
  const phoneState = selectedExtension ? phoneStates[selectedExtension.id] ?? 'offline' : 'offline'
  const phoneMessage = selectedExtension ? phoneMessages[selectedExtension.id] ?? '' : ''
  const callState = callExtensionID ? phoneStates[callExtensionID] ?? 'offline' : 'offline'

  useEffect(() => {
    let active = true
    const refresh = async () => {
      try {
        const response = await gatewayFetch('/v1/status')
        if (!response.ok) throw new Error(`Backend returned ${response.status}`)
        await response.json()
        if (active) {
          setLoadState('online')
          setUpdatedAt(new Date())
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
  const callAttempt = useRef<{ key: string; extensionId: string; direction: CallRecordItem['direction']; tenantId: string; remoteNumber: string; startedAt: string; established: boolean } | null>(null)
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
    if (!finished || !/^\+?[0-9*#]{2,32}$/.test(finished.remoteNumber)) return
    const disposition = finished.established ? 'answered' : finished.direction === 'incoming' ? 'missed' : 'cancelled'
    void gatewayFetch('/v1/me/calls', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [tenantHeader]: finished.tenantId },
      body: JSON.stringify({
        extensionId: finished.extensionId,
        direction: finished.direction,
        remoteNumber: finished.remoteNumber,
        startedAt: finished.startedAt,
        endedAt: new Date().toISOString(),
        disposition,
      }),
    }).then(response => {
      if (response.ok) void queryClient.invalidateQueries({ queryKey: ['myCalls'] })
    }).catch(() => undefined)
  }, [call, callExtensionID, callState, queryClient, tenant?.id])
  const callNumber = (numberToCall: string) => {
    if (!selectedExtension) return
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
      setPhoneMessages(current => ({ ...current, [extension.id]: `Extension ${extension.number} is registered and ready.` }))
    } catch (error) {
      setRegisteredExtensionIDs(current => current.filter(id => id !== extension.id))
      setPhoneMessages(current => ({ ...current, [extension.id]: error instanceof Error ? error.message : 'Could not register extension' }))
      throw error
    }
  }
  const disconnectExtension = async (extension: ExtensionItem) => {
    await softphones.current.get(extension.id)?.disconnect()
    softphones.current.delete(extension.id)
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
  const hangup = () => { void softphones.current.get(callExtensionID)?.hangup().catch((error) => setPhoneMessages(current => ({ ...current, [callExtensionID]: error instanceof Error ? error.message : 'Could not end call' }))) }
  const answer = () => { void softphones.current.get(callExtensionID)?.answer().catch((error) => setPhoneMessages(current => ({ ...current, [callExtensionID]: error instanceof Error ? error.message : 'Could not answer call' }))) }
  const toggleMute = () => { const next = !muted; void softphones.current.get(callExtensionID)?.setMuted(next).then(() => setMuted(next)).catch((error) => setPhoneMessages(current => ({ ...current, [callExtensionID]: error instanceof Error ? error.message : 'Could not change microphone' }))) }
  const sendDTMF = (tone: string) => softphones.current.get(callExtensionID)?.sendDTMF(tone) ?? Promise.reject(new Error('No active phone line'))
  const sendingTones = Boolean(call) && callState === 'in_call'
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
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return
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
  }, [pressKey, sendingTones])
  const disconnectAll = () => {
    const clients = [...softphones.current.values()]
    softphones.current.clear()
    return Promise.allSettled(clients.map(client => client.disconnect()))
  }
  const signOut = () => {
    // Logout must not be held hostage by a slow SIP unregister/network timeout.
    void disconnectAll()
    void changeTenant(null)
    // A top-level same-origin navigation is more reliable across browsers than
    // submitting a dynamically-created form, and lets the Gateway redirect to Keycloak.
    window.location.assign('/v1/auth/logout')
  }

  useEffect(() => {
    disposed.current = false
    const unsubscribe = onBeforeTenantChange(disconnectAll)
    return () => {
      disposed.current = true
      unsubscribe()
      void disconnectAll()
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
  const canCall = canPlaceCalls && phoneState === 'registered' && !!selectedExtension

  return (
    <TooltipProvider>
      <SidebarProvider defaultOpen={true}>
        <AppSidebar onLogout={signOut} callActive={call !== null} />
        <SidebarInset className="min-h-svh bg-background">
      <main className="min-h-svh px-5 pb-8 sm:px-8 lg:px-10">
        <header className="flex h-[68px] items-center justify-between border-b border-border">
          <div className="flex min-w-0 items-center gap-3 text-sm text-muted-foreground">
            <SidebarTrigger className="md:hidden" aria-label="Open navigation" />
            <AppBreadcrumb tenantName={tenant?.name} />
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex" aria-live="polite">
              <span className={`size-2 rounded-full ${loadState === 'online' ? 'bg-connected' : loadState === 'offline' ? 'bg-fault' : 'bg-signal-amber'}`} />
              {loadState === 'online' ? 'System up' : loadState === 'offline' ? 'System unavailable' : 'Connecting'}
              {updatedAt && <span className="font-mono text-[11px]">{updatedAt.toLocaleTimeString()}</span>}
            </div>
            {canRegisterExtensions && <Button variant="ghost" size="sm" className="gap-2 text-muted-foreground" onClick={() => setVoiceOpen(true)}>
              <AudioLines className="size-4" /><span>Voice</span><span className={`size-2 rounded-full ${phoneReady ? 'bg-connected' : 'bg-muted-foreground/40'}`} />
            </Button>}
            {phoneReady && <Button variant="outline" size="sm" className="gap-2" onClick={() => setPhoneOpen(true)}>
              <Phone className="size-4" /><span className="hidden sm:inline">Phone</span>
            </Button>}
            <Sheet open={phoneOpen && phoneReady} onOpenChange={setPhoneOpen}>
              <SheetContent className="w-full overflow-y-auto border-0 bg-transparent p-3 sm:max-w-[390px]">
                <SheetHeader className="sr-only"><SheetTitle>Softphone</SheetTitle><SheetDescription>Place a call using a registered extension.</SheetDescription></SheetHeader>
                {selectedExtension && <PhoneDock number={number} setNumber={setNumber} sentTones={sentTones} sendingTones={sendingTones} onPressKey={pressKey} phoneState={phoneState} phoneMessage={dtmfError || phoneMessage} extension={selectedExtension} registeredExtensions={registeredExtensions} onSelectExtension={setSelectedExtensionID} onCall={startCall} onHangup={hangup} canPlaceCalls={canPlaceCalls} />}
              </SheetContent>
            </Sheet>
            {canRegisterExtensions && <VoiceDialog
              open={voiceOpen}
              onOpenChange={setVoiceOpen}
              extensions={provisionedExtensions}
              registeredExtensionIDs={registeredExtensionIDs}
              phoneStates={phoneStates}
              phoneMessages={phoneMessages}
              loading={assignedExtensionsQuery.isPending}
              error={assignedExtensionsQuery.error?.message ?? ''}
              onRegister={connectExtension}
              onUnregister={disconnectExtension}
              onOpenPhone={() => { setVoiceOpen(false); setPhoneOpen(true) }}
            />}
            <Button type="button" variant="ghost" size="icon" aria-label="Sign out" title="Sign out" onClick={signOut}><LogOut className="size-4"/></Button>
          </div>
        </header>

        {call && <ActiveCallBanner call={call} state={callState} muted={muted} message={dtmfError || (callExtensionID ? phoneMessages[callExtensionID] ?? '' : '')} onAnswer={answer} onHangup={hangup} onToggleMute={toggleMute} />}

        <Routes>
          <Route path="/" element={<CallDeskPage loadState={loadState} canSeeCalls={canSeeCalls} canCall={canCall} onCall={callNumber} phoneConnected={phoneState === 'registered' || phoneState === 'in_call'} />} />
          <Route path="/users" element={allow(can('users.manage'), <UsersPage currentUserID={profile.id} />)} />
          <Route path="/users/:userID" element={allow(can('users.manage'), <UserDetailRoute viewerIsOwner={platformAdmin || me.role.trim().toLowerCase() === 'owner'} currentUserID={profile.id} />)} />
          <Route path="/extensions" element={allow(can('extensions.manage'), <ExtensionsPage key="internal" view="internal" />)} />
          <Route path="/extensions/:extensionID" element={allow(can('extensions.manage'), <ExtensionDetailRoute />)} />
          <Route path="/sip-trunks" element={allow(can('trunks.manage'), <ExtensionsPage key="trunks" view="trunks" />)} />
          <Route path="/dialplan" element={allow(can('dialplans.manage'), <DialplanPage />)} />
          <Route path="/dialplan/:context" element={allow(can('dialplans.manage'), <DialplanPage />)} />
          <Route path="/dialplan/:context/:extension" element={allow(can('dialplans.manage'), <DialplanRoutePage />)} />
          <Route path="/address-book" element={allow(canPlaceCalls, <AddressBookPage canCall={canCall} onCall={callNumber} />)} />
          <Route path="/history" element={allow(canSeeCalls, <HistoryPage canCall={canCall} onCall={callNumber} />)} />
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
      </main>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}

export default App
