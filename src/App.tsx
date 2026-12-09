import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router'
import {
  Activity,
  ArrowUpRight,
  AudioLines,
  Delete,
  CircleHelp,
  Headphones,
  PhoneCall,
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Clock3,
  LogOut,
} from 'lucide-react'
import { AppSidebar } from '@/components/app-sidebar'
import { LoginPage } from '@/LoginPage'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { EchoSoftphone, type CallInfo, type PhoneState, type SoftphoneCredentials } from '@/lib/softphone'
import { useQuery, useQueryClient } from '@tanstack/react-query'

type AriStatus = {
  state: 'connected' | 'disconnected' | 'not_configured' | 'error' | string
  last_error?: string
  last_event?: string
  event_count: number
}

type DevStatus = {
  service: string
  time: string
  state?: string
  asterisk_ari?: AriStatus
  asterisk_realtime?: { state: string; last_error?: string }
  database?: { state: string; method: string; checked_at?: string }
}

type LoadState = 'loading' | 'online' | 'offline'
type ExtensionItem = { id: string; number: string; name: string; provisioningState?: 'pending' | 'active' | 'error' }
type UserItem = { id: string; email: string; name: string; role: string }
type SIPTrunkItem = { id: string; name: string; provider: 'generic' | 'twilio'; sipDomain: string; outboundProxy: string; authType: 'ip_acl' | 'credentials'; authUsername?: string; hasCredentials: boolean; enabled: boolean; provisioningState: 'pending' | 'active' | 'error' }
type DialplanRule = { id: string; context: string; extension: string; priority: number; app: string; appData: string }

const keys = [
  ['1', ''], ['2', 'ABC'], ['3', 'DEF'],
  ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'],
  ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'],
  ['*', ''], ['0', '+'], ['#', ''],
]

function App() {
  const location = useLocation()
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
  const softphones = useRef(new Map<string, EchoSoftphone>())
  const [authenticated, setAuthenticated] = useState<boolean | null>(null)
  const [userRole, setUserRole] = useState('agent')
  const [userPermissions, setUserPermissions] = useState<string[]>([])
  const [profile, setProfile] = useState({ name: '', email: '' })
  const assignedExtensionsQuery = useQuery({
    queryKey: ['myExtensions'],
    enabled: authenticated === true,
    queryFn: async () => {
      const response = await fetch('/v1/me/extensions', { credentials: 'same-origin', cache: 'no-store' })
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
    fetch('/v1/auth/me', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (response) => { if (active) { setAuthenticated(response.ok); if (response.ok) { const user = await response.json() as { role?: string; permissions?: string[]; name?: string; email?: string }; setUserRole(user.role ?? 'agent'); setUserPermissions(user.permissions ?? []); setProfile({ name: user.name?.trim() || 'Signed-in user', email: user.email?.trim() || '' }) } } })
      .catch(() => { if (active) setAuthenticated(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    const refresh = async () => {
      try {
        const response = await fetch('/v1/status', { credentials: 'same-origin', cache: 'no-store' })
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

  // Role strings are authoritative server data; normalize casing/whitespace
  // so legacy rows such as `Owner` still receive the expected admin console.
  const isAdmin = ['owner', 'admin'].includes(userRole.trim().toLowerCase())
  const canRegisterExtensions = isAdmin || userPermissions.includes('calls.register_extension')
  const canPlaceCalls = isAdmin || userPermissions.includes('calls.make_call')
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
      const response = await fetch(`/v1/me/extensions/${extension.id}/softphone`, { credentials: 'same-origin', cache: 'no-store' })
      if (!response.ok) {
        const detail = (await response.text()).trim()
        throw new Error(detail || `Phone setup failed (${response.status})`)
      }
      const credentials = await response.json() as SoftphoneCredentials
      await getSoftphone(extension).register(credentials, extension.number)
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
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return
      const target = event.target
      if (target instanceof HTMLElement) {
        const tag = target.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return
      }
      if (event.key === 'Backspace') {
        if (callState === 'in_call') return
        event.preventDefault()
        setNumber(current => current.slice(0, -1))
        return
      }
      if (!/^[0-9*#]$/.test(event.key)) return
      // During a call the banner owns these keys so the tone is sent once and shown.
      if (call && callState === 'in_call') return
      event.preventDefault()
      appendDigit(event.key)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [appendDigit, call, callState])
  const signOut = () => {
    // Logout must not be held hostage by a slow SIP unregister/network timeout.
    for (const client of softphones.current.values()) {
      try { void client.disconnect().catch(() => undefined) } catch { /* Continue logging out. */ }
    }
    softphones.current.clear()
    // A top-level same-origin navigation is more reliable across browsers than
    // submitting a dynamically-created form, and lets the Gateway redirect to Keycloak.
    window.location.assign('/v1/auth/logout')
  }

  useEffect(() => () => { for (const client of softphones.current.values()) void client.disconnect() }, [])

  if (location.pathname === '/login') {
    if (authenticated === null) return <div className="grid min-h-svh place-items-center text-sm text-muted-foreground">Checking your session…</div>
    if (authenticated) return <Navigate to="/" replace />
    return <LoginPage onLoginSuccess={() => setAuthenticated(true)} />
  }
  if (authenticated === null) return <div className="grid min-h-svh place-items-center text-sm text-muted-foreground">Checking your session…</div>
  if (!authenticated) return <Navigate to="/login" replace />

  return (
    <TooltipProvider>
      <SidebarProvider defaultOpen={true}>
        <AppSidebar onLogout={signOut} isAdmin={isAdmin} permissions={userPermissions} user={profile} />
        <SidebarInset className="min-h-svh bg-background">
      <main className="min-h-svh px-5 pb-8 sm:px-8 lg:px-10">
        <header className="flex h-[68px] items-center justify-between border-b border-border">
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <SidebarTrigger className="md:hidden" aria-label="Open navigation" />
            <span className="font-medium text-foreground">EchoPBX</span><span>/</span><span>Call desk</span>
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
                {selectedExtension && <PhoneDock number={number} setNumber={setNumber} appendDigit={appendDigit} phoneState={phoneState} phoneMessage={phoneMessage} extension={selectedExtension} registeredExtensions={registeredExtensions} onSelectExtension={setSelectedExtensionID} onCall={startCall} canPlaceCalls={canPlaceCalls} />}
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

        {call && <ActiveCallBanner call={call} state={callState} muted={muted} message={callExtensionID ? phoneMessages[callExtensionID] ?? '' : ''} onAnswer={answer} onHangup={hangup} onToggleMute={toggleMute} onSendDTMF={sendDTMF} />}

        <Routes>
          <Route path="/" element={
            <>

        <section className="flex flex-col justify-between gap-5 py-8 sm:flex-row sm:items-end">
          <div>
            <p className="mb-2 text-sm font-medium text-connected">Operator workspace</p>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Your call desk</h1>
            <p className="mt-2 max-w-xl text-sm text-muted-foreground">A clear line to your team and customers.</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Activity className="size-4" aria-hidden="true" />
            <span>{loadState === 'online' ? 'System is up' : loadState === 'offline' ? 'System is unavailable' : 'Checking system status'}</span>
          </div>
        </section>

        <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-7">
            <section className="relative overflow-hidden rounded-2xl bg-control-room px-6 py-7 text-white sm:px-8 sm:py-9" aria-labelledby="connection-title">
              <div className="absolute -right-20 -top-28 size-80 rounded-full border border-white/[0.07] shadow-[0_0_0_32px_rgba(255,255,255,0.02),0_0_0_64px_rgba(255,255,255,0.015)]" aria-hidden="true" />
              <div className="relative flex flex-col justify-between gap-7 md:flex-row md:items-end">
                <div className="max-w-lg">
                  <Badge className={`mb-4 border-0 ${loadState === 'online' ? 'bg-connected/20 text-emerald-200' : 'bg-signal-amber/20 text-amber-100'}`}>
                    <span className={`mr-1.5 size-1.5 rounded-full ${loadState === 'online' ? 'bg-emerald-300' : 'bg-signal-amber'}`} />
                    {loadState === 'offline' ? 'System unavailable' : 'System up'}
                  </Badge>
                  <h2 id="connection-title" className="text-2xl font-semibold tracking-tight sm:text-[28px]">
                    {loadState === 'offline' ? 'EchoPBX is unavailable' : 'Ready when you are.'}
                  </h2>
                  <p className="mt-3 max-w-md text-sm leading-6 text-slate-300">
                    {loadState === 'offline' ? 'Please try again in a moment.' : 'Open Voice to connect an assigned line, then place and receive calls from your desk.'}
                  </p>
                </div>
                <div className="flex items-center gap-2 border-t border-white/15 pt-5 text-sm md:border-l md:border-t-0 md:pl-7 md:pt-0"><span className={`size-2 rounded-full ${loadState === 'online' ? 'bg-emerald-300' : 'bg-signal-amber'}`} />{loadState === 'online' ? 'Available' : 'Unavailable'}</div>
              </div>
            </section>

            <Card className="border-border/80 shadow-none">
              <CardHeader className="flex-row items-start justify-between space-y-0">
                <div>
                  <CardTitle className="text-base">Recent calls</CardTitle>
                  <CardDescription className="mt-1">Calls will appear here after call control is enabled.</CardDescription>
                </div>
                <Button variant="ghost" size="icon" aria-label="Recent call help" title="Recent call help"><CircleHelp /></Button>
              </CardHeader>
              <CardContent>
                <div className="flex min-h-24 items-center gap-4 border-t border-border pt-5 text-sm text-muted-foreground">
                  <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-secondary-foreground"><Headphones className="size-5" /></div>
                  <div><p className="font-medium text-foreground">No calls yet</p><p className="mt-1">Set up a user extension to start using the web phone.</p></div>
                  <ArrowUpRight className="ml-auto size-4" aria-hidden="true" />
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="hidden xl:block"><p className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">Open the phone from the top-right button. It stays available as you navigate.</p></div>
        </div>

        <footer className="mt-10 flex flex-wrap justify-between gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
          <span>EchoPBX development console</span>
          <span>{phoneState === 'registered' || phoneState === 'in_call' ? 'Browser phone connected' : 'Browser phone requires SIP-over-WSS and TURN configuration'}</span>
        </footer>
            </>
          } />
          <Route path="/users" element={userPermissions.includes('users.manage') || isAdmin ? <UsersPage /> : <Navigate to="/" replace />} />
          <Route path="/users/:userID" element={userPermissions.includes('users.manage') || isAdmin ? <UserDetailRoute /> : <Navigate to="/" replace />} />
          <Route path="/extensions" element={userPermissions.includes('extensions.manage') || isAdmin ? <ExtensionsPage /> : <Navigate to="/" replace />} />
          <Route path="/extensions/:extensionID" element={userPermissions.includes('extensions.manage') || isAdmin ? <ExtensionDetailRoute /> : <Navigate to="/" replace />} />
          <Route path="/dialplan" element={userPermissions.includes('dialplans.manage') || isAdmin ? <DialplanPage /> : <Navigate to="/" replace />} />
          <Route path="/history" element={userPermissions.includes('calls.history.view') || isAdmin ? <RouteScreen path="/history" /> : <Navigate to="/" replace />} />
          <Route path="/settings" element={<RouteScreen path="/settings" />} />
          <Route path="/settings/roles" element={userPermissions.includes('system.roles.manage') || isAdmin ? <RolesPage /> : <Navigate to="/" replace />} />
          <Route path="/settings/state" element={userPermissions.includes('system.state.view') || isAdmin ? <SystemStatePage /> : <Navigate to="/" replace />} />
          <Route path="*" element={<RouteScreen path={location.pathname} />} />
        </Routes>
      </main>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}

type RoleRecord = { name: string; description: string; systemRole: boolean; permissions: string[] }
const permissionGroups = [
  { title: 'Calls', items: [{ key: 'calls.register_extension', label: 'Register an extension', help: 'Connect an assigned line to the web phone.' }, { key: 'calls.make_call', label: 'Place calls', help: 'Start outbound calls from the Call Desk.' }, { key: 'calls.history.view', label: 'View call history', help: 'See recent and past calls.' }] },
  { title: 'Users', items: [{ key: 'users.manage', label: 'Manage users', help: 'View user accounts, assign roles, and assign extensions.' }] },
  { title: 'Extensions', items: [{ key: 'extensions.manage', label: 'Manage extensions', help: 'Create, view, update, and provision extensions.' }] },
  { title: 'Dialplans', items: [{ key: 'dialplans.manage', label: 'Manage dialplans', help: 'View and manage call routing rules.' }] },
  { title: 'System', items: [{ key: 'trunks.manage', label: 'Manage SIP trunks', help: 'Configure carrier connections.' }, { key: 'system.roles.manage', label: 'Manage roles', help: 'Create roles and choose their permissions.' }, { key: 'system.state.view', label: 'View system state', help: 'See service metrics and connection diagnostics.' }] },
]
function RolesPage() {
  const [roles,setRoles]=useState<RoleRecord[]>([]), [permissions,setPermissions]=useState<string[]>([])
  const [catalogReady,setCatalogReady]=useState(false)
  const [name,setName]=useState(''), [description,setDescription]=useState(''), [selected,setSelected]=useState<string[]>([]), [editing,setEditing]=useState(''), [error,setError]=useState(''), [notice,setNotice]=useState('')
  const [dialogOpen,setDialogOpen]=useState(false)
  const [viewRole,setViewRole]=useState<RoleRecord|null>(null)
  const load=async()=>{
    setError('')
    const [rolesResponse,permissionsResponse]=await Promise.all([fetch('/v1/roles',{credentials:'same-origin'}),fetch('/v1/permissions',{credentials:'same-origin'})])
    const failures:string[]=[]
    if(rolesResponse.ok){const result=await rolesResponse.json() as RoleRecord[];const aliases:Record<string,string[]>={'calls.use':['calls.register_extension','calls.make_call'],'history.view':['calls.history.view'],'dialplan.manage':['dialplans.manage']};setRoles(result.map(role=>({...role,permissions:role.permissions.flatMap(p=>aliases[p]??[p])})))}
    else failures.push(`Roles API returned HTTP ${rolesResponse.status}.`)
    if(permissionsResponse.ok){const result=await permissionsResponse.json() as string[];const required=permissionGroups.flatMap(group=>group.items.map(item=>item.key));const ready=required.every(key=>result.includes(key));setCatalogReady(ready);setPermissions(result.filter(key=>required.includes(key)));if(!ready)failures.push('The gateway permission catalog is outdated or incomplete. Deploy the updated gateway and apply migration 007.')}
    else failures.push(`Permission catalog API returned HTTP ${permissionsResponse.status}.`)
    if(failures.length)setError(`${failures.join(' ')} Confirm the latest gateway is running and migrations 006/007 are applied to its database.`)
  }
  useEffect(()=>{void load().catch(e=>setError(e instanceof Error?e.message:'Could not load roles.'))},[])
  const reset=()=>{setName('');setDescription('');setSelected([]);setEditing('');setError('')}
  const save=async(e:FormEvent)=>{e.preventDefault();setError('');const response=await fetch(editing?`/v1/roles/${encodeURIComponent(editing)}`:'/v1/roles',{method:editing?'PUT':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,description,permissions:selected})});if(!response.ok){setError((await response.text())||'Could not save role.');return}reset();setDialogOpen(false);setNotice('Role saved.');await load()}
  const edit=(role:RoleRecord)=>{setError('');setEditing(role.name);setName(role.name);setDescription(role.description);setSelected(role.permissions);setDialogOpen(true)}
  const add=()=>{reset();setDialogOpen(true)}
  const remove=async(role:RoleRecord)=>{if(role.systemRole)return;if(!window.confirm(`Delete role “${role.name}”?`))return;const response=await fetch(`/v1/roles/${encodeURIComponent(role.name)}`,{method:'DELETE',credentials:'same-origin'});if(!response.ok){setError((await response.text())||'Could not delete role.');return}await load()}
  return <section className="py-8"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-medium text-connected">System settings</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Roles</h1><p className="mt-2 text-sm text-muted-foreground">Create roles and grant only the access each team needs.</p></div><Button onClick={add}>Add role</Button></div>
    {(error||notice)&&<p role={error?'alert':'status'} className="mt-5 text-sm">{error||notice}</p>}
    <Card className="mt-7 shadow-none"><CardHeader><CardTitle>Available roles</CardTitle><CardDescription>System roles are read-only. View them to inspect their access; custom roles can be edited or deleted. Assign roles to users in Users.</CardDescription></CardHeader><CardContent className="space-y-3">{roles.map(role=><div key={role.name} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"><div><p className="font-medium">{role.name} {role.systemRole&&<Badge variant="secondary">System role · read-only</Badge>}</p><p className="text-sm text-muted-foreground">{role.description||'No description'} · {role.permissions.length} permissions</p></div><div className="flex gap-2">{role.systemRole?<Button variant="outline" size="sm" onClick={()=>setViewRole(role)}>View details</Button>:<><Button variant="outline" size="sm" onClick={()=>edit(role)}>Edit</Button><Button variant="ghost" size="sm" onClick={()=>void remove(role)}>Delete</Button></>}</div></div>)}{roles.length===0&&<div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground"><p className="font-medium text-foreground">No roles were returned by the gateway.</p><p className="mt-1">Confirm migration 006 created the roles table and seeded owner, admin, supervisor, and agent in the same database used by EchoPBX.</p></div>}{permissions.length===0&&<p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">The gateway returned no permission catalog. The role editor needs the updated gateway API before permissions can be configured.</p>}</CardContent></Card>
    <Dialog open={dialogOpen} onOpenChange={open=>{setDialogOpen(open);if(!open)reset()}}><DialogContent><DialogHeader><DialogTitle>{editing?'Edit role':'Add role'}</DialogTitle><DialogDescription>Choose a clear name, then grant only the actions this role needs.</DialogDescription></DialogHeader><form onSubmit={save} className="space-y-5"><div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-medium">Role name<Input className="mt-1" value={name} onChange={e=>setName(e.target.value)} disabled={!!editing} required minLength={2} maxLength={40}/></label><label className="block text-sm font-medium">Description<Input className="mt-1" value={description} onChange={e=>setDescription(e.target.value)} maxLength={240}/></label></div><fieldset><legend className="mb-3 text-sm font-semibold">Permissions</legend>{permissions.length===0?<p className="rounded-md bg-secondary p-3 text-sm text-muted-foreground">No current permissions were provided by the gateway. Deploy the updated gateway and apply migration 007.</p>:<div className="grid gap-3 sm:grid-cols-2">{permissionGroups.map(group=><section key={group.title} className="rounded-lg border border-border p-3"><h3 className="mb-2 text-sm font-semibold">{group.title}</h3>{group.items.filter(item=>permissions.includes(item.key)).map(item=><label key={item.key} className="flex cursor-pointer gap-2 border-t border-border py-2.5"><input className="mt-1 accent-primary" type="checkbox" checked={selected.includes(item.key)} onChange={e=>setSelected(current=>e.target.checked?[...current,item.key]:current.filter(value=>value!==item.key))}/><span><span className="block text-sm font-medium">{item.label}</span><span className="block text-xs leading-5 text-muted-foreground">{item.help}</span></span></label>)}</section>)}</div>}</fieldset>{error&&<p role="alert" className="text-sm text-fault">{error}</p>}<div className="flex justify-end gap-2 border-t border-border pt-4"><Button type="button" variant="outline" onClick={()=>setDialogOpen(false)}>Cancel</Button><Button type="submit" disabled={!catalogReady}>{editing?'Save changes':'Create role'}</Button></div></form></DialogContent></Dialog>
    <Dialog open={viewRole!==null} onOpenChange={open=>{if(!open)setViewRole(null)}}><DialogContent><DialogHeader><DialogTitle>{viewRole?.name} <Badge variant="secondary" className="ml-2">System role</Badge></DialogTitle><DialogDescription>{viewRole?.description||'Built-in role'} · Read-only. System roles cannot be changed or deleted.</DialogDescription></DialogHeader><div className="grid gap-3 sm:grid-cols-2">{permissionGroups.map(group=><section key={group.title} className="rounded-lg border border-border p-3"><h3 className="mb-2 text-sm font-semibold">{group.title}</h3>{group.items.filter(item=>permissions.includes(item.key)).map(item=>{const granted=!!viewRole?.permissions.includes(item.key);return <div key={item.key} className="flex gap-2 border-t border-border py-2.5"><span aria-label={granted?'Granted':'Not granted'} className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded-full text-[10px] ${granted?'bg-connected/15 text-connected':'bg-muted text-muted-foreground'}`}>{granted?'✓':'–'}</span><span><span className="block text-sm font-medium">{item.label}</span><span className="block text-xs leading-5 text-muted-foreground">{granted?item.help:'Not granted'}</span></span></div>})}</section>)}</div><div className="flex justify-end border-t border-border pt-4"><Button variant="outline" onClick={()=>setViewRole(null)}>Close</Button></div></DialogContent></Dialog>
  </section>
}

function SystemStatePage(){const [data,setData]=useState<DevStatus|null>(null),[error,setError]=useState('');useEffect(()=>{let alive=true;const load=()=>fetch('/v1/system/state',{credentials:'same-origin',cache:'no-store'}).then(async r=>{if(!r.ok)throw new Error('Could not load system diagnostics.');const value=await r.json();if(alive)setData(value)}).catch(e=>alive&&setError(e.message));void load();const timer=window.setInterval(load,5000);return()=>{alive=false;window.clearInterval(timer)}},[]);const rows=[['EchoPBX service',data?.service??'loading'],['Asterisk ARI',data?.asterisk_ari?.state??'unknown'],['EchoPBX database',data?.database?.state??'unknown'],['Asterisk Realtime',data?.asterisk_realtime?.state??'unknown'],['ARI events',String(data?.asterisk_ari?.event_count??'—')],['Last ARI event',data?.asterisk_ari?.last_event??'—']];return <section className="py-8"><p className="text-sm font-medium text-connected">System settings</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">System state</h1><p className="mt-2 text-sm text-muted-foreground">Live service health and connection diagnostics. Visible to administrators only.</p>{error&&<p role="alert" className="mt-5 text-sm text-fault">{error}</p>}<div className="mt-7 grid gap-3 md:grid-cols-2">{rows.map(([label,value])=><Card key={label}><CardHeader className="pb-2"><CardDescription>{label}</CardDescription><CardTitle className="text-xl">{value}</CardTitle></CardHeader></Card>)}</div></section>}

function RouteScreen({ path }: { path: string }) {
  const pages: Record<string, { title: string; description: string; action: string }> = {
    '/history': { title: 'Call history', description: 'Call history will appear here when call control is connected.', action: 'View recent calls' },
    '/dialplan': { title: 'Dialplan', description: 'View and manage Asterisk Realtime dialplan rules from EchoPBX.', action: 'Dialplan entries will appear after Asterisk Realtime is configured.' },
    '/settings': { title: 'System settings', description: 'Configure integrations and telephony settings.', action: 'Settings are not available yet' },
  }
  const page = pages[path] ?? { title: 'Not found', description: 'This screen is not available.', action: 'Return to call desk' }
  return <section className="py-10"><p className="text-sm font-medium text-connected">EchoPBX workspace</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">{page.title}</h1><p className="mt-3 max-w-xl text-sm text-muted-foreground">{page.description}</p><p className="mt-8 rounded-xl border border-border bg-card p-5 text-sm">{page.action}</p><Link className="mt-6 inline-block text-sm font-medium text-connected hover:underline" to="/">← Back to call desk</Link></section>
}

function DialplanPage() {
  const [rules, setRules] = useState<DialplanRule[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const load = async () => {
    setLoading(true); setError('')
    try {
      const response = await fetch('/v1/dialplan', { credentials: 'same-origin', cache: 'no-store' })
      if (!response.ok) throw new Error(response.status === 503 ? 'Asterisk Realtime is not configured or available yet.' : 'You need an administrator account to view the dialplan.')
      setRules(await response.json() as DialplanRule[])
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load the dialplan.') }
    finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])
  return <section className="py-8">
    <p className="text-sm font-medium text-connected">Configuration</p>
    <div className="mt-2 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-3xl font-semibold tracking-tight">Dialplan</h1><p className="mt-2 max-w-2xl text-sm text-muted-foreground">EchoPBX-managed call routes from Asterisk Realtime. Other contexts and dialplan rules are not shown here.</p></div><Button variant="outline" onClick={() => void load()} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</Button></div>
    {error && <p role="alert" className="mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}
    <Card className="mt-7 shadow-none"><CardHeader><CardTitle className="text-base">Internal call routes</CardTitle><CardDescription>{rules.length} rule{rules.length === 1 ? '' : 's'} in EchoPBX-managed contexts.</CardDescription></CardHeader><CardContent>
      {loading ? <p className="py-5 text-sm text-muted-foreground">Loading Asterisk Realtime rules…</p> : rules.length ? <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead><tr className="border-b text-xs text-muted-foreground"><th className="pb-3 font-medium">Context</th><th className="pb-3 font-medium">Number</th><th className="pb-3 font-medium">Priority</th><th className="pb-3 font-medium">Action</th><th className="pb-3 font-medium">Target</th></tr></thead><tbody className="divide-y divide-border">{rules.map(rule => <tr key={rule.id}><td className="py-3 font-mono text-xs">{rule.context}</td><td className="py-3 font-mono">{rule.extension}</td><td className="py-3 tabular-nums">{rule.priority}</td><td className="py-3">{rule.app}</td><td className="py-3 font-mono text-xs">{rule.appData}</td></tr>)}</tbody></table></div> : !error && <p className="py-6 text-sm text-muted-foreground">No EchoPBX call routes yet. Provision an internal extension to create its Realtime route.</p>}
    </CardContent></Card>
  </section>
}

function UsersPage(){
  const [users,setUsers]=useState<UserItem[]>([])
  const [error,setError]=useState('')
  useEffect(()=>{let active=true;fetch('/v1/users',{credentials:'same-origin'}).then(async response=>{if(!response.ok)throw new Error('You need an administrator account to view users.');const items=(await response.json()) as UserItem[];if(active)setUsers(items)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[])
  return <section className="py-8"><p className="text-sm font-medium text-connected">Configuration</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Users</h1><p className="mt-2 text-sm text-muted-foreground">Review active accounts and manage which extensions they can use.</p>
    {error&&<p role="alert" className="mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}
    <Card className="mt-7 shadow-none"><CardHeader><CardTitle className="text-base">Active users</CardTitle><CardDescription>{users.length} user{users.length===1?'':'s'} in this EchoPBX instance.</CardDescription></CardHeader><CardContent>
      <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead><tr className="border-b text-xs text-muted-foreground"><th className="pb-3 font-medium">Name</th><th className="pb-3 font-medium">Email</th><th className="pb-3 font-medium">Role</th><th className="pb-3 text-right font-medium">Actions</th></tr></thead><tbody className="divide-y divide-border">{users.map(user=><tr key={user.id}><td className="py-3 font-medium">{user.name}</td><td className="py-3 text-muted-foreground">{user.email}</td><td className="py-3 capitalize text-muted-foreground">{user.role}</td><td className="py-3 text-right"><Link className="font-medium text-connected hover:underline" to={`/users/${user.id}`}>View details</Link></td></tr>)}</tbody></table></div>
      {!users.length&&!error&&<p className="py-6 text-sm text-muted-foreground">No active users found.</p>}
    </CardContent></Card>
  </section>
}

function UserDetailRoute() {
  const { userID = '' } = useParams()
  return <UserDetailPage userID={userID} />
}

function UserDetailPage({ userID }: { userID: string }) {
  const [user, setUser] = useState<UserItem | null>(null)
  const [availableRoles, setAvailableRoles] = useState<{name:string;description:string}[]>([])
  const [extensions, setExtensions] = useState<ExtensionItem[]>([])
  const [assigned, setAssigned] = useState<ExtensionItem[]>([])
  const [extensionID, setExtensionID] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    setError('')
    const [userResponse, extensionResponse, assignmentResponse, rolesResponse] = await Promise.all([
      fetch(`/v1/users/${userID}`, { credentials: 'same-origin' }),
      fetch('/v1/extensions', { credentials: 'same-origin' }),
      fetch(`/v1/users/${userID}/extensions`, { credentials: 'same-origin' }),
      fetch('/v1/roles/assignable', { credentials: 'same-origin' }),
    ])
    if (userResponse.status === 404) throw new Error('This user was not found or is inactive.')
    if (!userResponse.ok || !extensionResponse.ok || !assignmentResponse.ok || !rolesResponse.ok) throw new Error('You need the user management permission to view and manage this user.')
    const [nextUser, nextExtensions, nextAssigned, nextRoles] = await Promise.all([
      userResponse.json() as Promise<UserItem>,
      extensionResponse.json() as Promise<ExtensionItem[]>,
      assignmentResponse.json() as Promise<ExtensionItem[]>,
      rolesResponse.json() as Promise<{name:string;description:string}[]>,
    ])
    setUser(nextUser)
    setExtensions(nextExtensions)
    setAssigned(nextAssigned)
    setAvailableRoles(nextRoles)
  }

  useEffect(() => {
    let active = true
    setLoading(true)
    void load().catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load user details.') }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [userID])

  const updateAssignment = async (targetExtensionID: string, method: 'PUT' | 'DELETE') => {
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`/v1/users/${userID}/extensions/${targetExtensionID}`, { method, credentials: 'same-origin' })
      if (!response.ok) throw new Error(method === 'PUT' ? 'Could not assign this extension.' : 'Could not remove this extension.')
      await load()
      if (method === 'PUT') setExtensionID('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update extension assignments.')
    } finally {
      setBusy(false)
    }
  }

  const updateRole = async (role: string) => {
    if (!user || role === user.role) return
    setBusy(true); setError('')
    try {
      const response = await fetch(`/v1/users/${userID}/role`, { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }) })
      if (!response.ok) throw new Error((await response.text()) || 'Could not change this user’s role.')
      setUser({ ...user, role })
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not change this user’s role.') }
    finally { setBusy(false) }
  }

  return <section className="py-8">
    <Link to="/users" className="text-sm font-medium text-connected hover:underline">← Users</Link>
    {loading ? <p className="mt-8 text-sm text-muted-foreground">Loading user details…</p> : error && !user ? <p role="alert" className="mt-6 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p> : user && <>
      <p className="mt-6 text-sm font-medium text-connected">Configuration / Users</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">{user.name}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{user.email}</p>
      {error && <p role="alert" className="mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}
      <Card className="mt-6 max-w-xl shadow-none"><CardHeader><CardTitle className="text-base">Access role</CardTitle><CardDescription>Choose what this user can see and manage in EchoPBX.</CardDescription></CardHeader><CardContent><Select value={user.role} onValueChange={value=>void updateRole(value)} disabled={busy}><SelectTrigger aria-label="User role"><SelectValue /></SelectTrigger><SelectContent>{availableRoles.map(role=><SelectItem key={role.name} value={role.name}>{role.name}{role.description?` — ${role.description}`:''}</SelectItem>)}</SelectContent></Select></CardContent></Card>
      <Card className="mt-7 shadow-none"><CardHeader><CardTitle className="text-base">Assigned extensions</CardTitle><CardDescription>Choose which internal extensions this user can use in the web phone.</CardDescription></CardHeader><CardContent>
        <ul className="divide-y divide-border">{assigned.map(extension => <li key={extension.id} className="flex items-center gap-3 py-3"><span className="font-mono text-sm">{extension.number}</span><span className="text-sm text-muted-foreground">{extension.name}</span><Button size="sm" variant="outline" className="ml-auto" disabled={busy} onClick={() => void updateAssignment(extension.id, 'DELETE')}>Remove</Button></li>)}</ul>
        {!assigned.length && <p className="py-4 text-sm text-muted-foreground">No internal extension is assigned to this user.</p>}
        <div className="mt-4 flex gap-2 border-t border-border pt-4">
          <Select value={extensionID} onValueChange={setExtensionID} disabled={busy}>
            <SelectTrigger aria-label="Extension to assign" className="min-w-0 flex-1">
              <SelectValue placeholder="Choose an extension" />
            </SelectTrigger>
            <SelectContent align="start">
              {extensions.filter(extension => !assigned.some(item => item.id === extension.id)).length === 0
                ? <SelectItem value="none" disabled>No available extensions</SelectItem>
                : extensions.filter(extension => !assigned.some(item => item.id === extension.id)).map(extension => <SelectItem key={extension.id} value={extension.id}>{extension.number} · {extension.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button disabled={!extensionID || extensionID === 'none' || busy} onClick={() => void updateAssignment(extensionID, 'PUT')}>Assign</Button>
        </div>
      </CardContent></Card>
    </>}
  </section>
}

function ExtensionDetailRoute() {
  const { extensionID = '' } = useParams()
  return <ExtensionDetailPage extensionID={extensionID} />
}

function ExtensionDetailPage({ extensionID }: { extensionID: string }) {
  const query = useQuery({
    queryKey: ['extensions'],
    queryFn: async () => {
      const response = await fetch('/v1/extensions', { credentials: 'same-origin' })
      if (!response.ok) throw new Error('You need an administrator account to view extension details.')
      return response.json() as Promise<ExtensionItem[]>
    },
  })
  const extension = query.data?.find(item => item.id === extensionID)

  return <section className="py-8">
    <Link to="/extensions" className="text-sm font-medium text-connected hover:underline">← Extensions</Link>
    {query.isPending ? <p className="mt-8 text-sm text-muted-foreground">Loading extension details…</p>
      : query.error ? <p role="alert" className="mt-6 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{query.error.message}</p>
      : !extension ? <p role="status" className="mt-6 rounded-lg border border-border p-4 text-sm text-muted-foreground">This extension was not found or is disabled.</p>
      : <>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-connected">Configuration / Extensions</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">{extension.number}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{extension.name}</p>
          </div>
          <Badge variant="outline" className={extension.provisioningState === 'active' ? 'border-connected/30 text-connected' : extension.provisioningState === 'error' ? 'border-fault/30 text-fault' : 'text-muted-foreground'}>{extension.provisioningState || 'active'}</Badge>
        </div>

        <div className="mt-7 grid gap-5 lg:grid-cols-2">
          <Card className="shadow-none">
            <CardHeader><CardTitle className="text-base">Extension</CardTitle><CardDescription>EchoPBX identity and provisioning state.</CardDescription></CardHeader>
            <CardContent className="space-y-4 text-sm">
              <DetailValue label="Number" value={extension.number} mono />
              <DetailValue label="Display name" value={extension.name} />
              <DetailValue label="Provisioning" value={extension.provisioningState || 'active'} />
              <DetailValue label="Asterisk endpoint" value={`echopbx_${extension.number}`} mono />
              <DetailValue label="SIP authentication" value="Generated and stored encrypted; password is never shown" />
            </CardContent>
          </Card>
          <Card className="shadow-none">
            <CardHeader><CardTitle className="text-base">Current phone settings</CardTitle><CardDescription>Values EchoPBX currently projects to Asterisk for this endpoint.</CardDescription></CardHeader>
            <CardContent className="space-y-4 text-sm">
              <DetailValue label="WebRTC" value="Enabled" />
              <DetailValue label="Audio codecs" value="Opus, G.711 μ-law" />
              <DetailValue label="Direct media" value="Disabled (media stays anchored through Asterisk)" />
              <DetailValue label="DTLS certificate" value="Generated automatically by Asterisk" />
              <p className="border-t border-border pt-4 text-xs leading-5 text-muted-foreground">Transport and dialplan context are supplied by Gateway configuration. Advanced PJSIP options are not editable here yet; EchoPBX intentionally does not expose every Asterisk database column as a user setting.</p>
            </CardContent>
          </Card>
        </div>
      </>}
  </section>
}

function DetailValue({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return <div className="grid gap-1 border-b border-border/70 pb-3 last:border-0 last:pb-0 sm:grid-cols-[145px_minmax(0,1fr)] sm:items-start">
    <span className="text-muted-foreground">{label}</span><span className={mono ? 'font-mono text-xs' : 'font-medium'}>{value}</span>
  </div>
}

function ExtensionsPage(){
  const queryClient = useQueryClient()
  const [view,setView]=useState<'internal'|'trunks'>('internal')
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false)
  const [number,setNumber]=useState(''),[extensionName,setExtensionName]=useState('')
  const [editingTrunkID,setEditingTrunkID]=useState('')
  const [trunkName,setTrunkName]=useState(''),[provider,setProvider]=useState<'generic'|'twilio'>('twilio'),[sipDomain,setSipDomain]=useState(''),[outboundProxy,setOutboundProxy]=useState('')
  const [authType,setAuthType]=useState<'ip_acl'|'credentials'>('ip_acl'),[authUsername,setAuthUsername]=useState(''),[password,setPassword]=useState('')

  const extensionsQuery=useQuery({queryKey:['extensions'],queryFn:async()=>{const response=await fetch('/v1/extensions',{credentials:'same-origin'});if(!response.ok)throw new Error('Could not load extensions.');return response.json() as Promise<ExtensionItem[]>}})
  const trunksQuery=useQuery({queryKey:['sipTrunks'],queryFn:async()=>{const response=await fetch('/v1/sip-trunks',{credentials:'same-origin'});if(!response.ok)throw new Error('Could not load SIP trunks.');return response.json() as Promise<SIPTrunkItem[]>}})
  const extensions=extensionsQuery.data??[]
  const trunks=trunksQuery.data??[]

  const createExtension=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setBusy(true);setError('');setNotice('')
    try{
      const response=await fetch('/v1/extensions',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({number,name:extensionName})})
      if(!response.ok)throw new Error((await response.text()).trim()||'Could not create extension.')
      const created=await response.json() as ExtensionItem
      setNumber('');setExtensionName('');setNotice(created.provisioningState==='active'?'Internal extension created and provisioned.':'Internal extension created. Retry provisioning from the extension list when Asterisk Realtime is available.');await queryClient.invalidateQueries({queryKey:['extensions']})
    }catch(e){setError(e instanceof Error?e.message:'Could not create extension.')}finally{setBusy(false)}
  }
  const provisionExtension=async(id:string)=>{
    setBusy(true);setError('');setNotice('')
    try{const response=await fetch(`/v1/extensions/${id}/provision`,{method:'POST',credentials:'same-origin'});if(!response.ok)throw new Error((await response.text()).trim()||'Could not provision extension.');setNotice('Extension provisioned in Asterisk Realtime.');await queryClient.invalidateQueries({queryKey:['extensions']})}
    catch(e){setError(e instanceof Error?e.message:'Could not provision extension.');await queryClient.invalidateQueries({queryKey:['extensions']})}finally{setBusy(false)}
  }
  const resetTrunkForm=()=>{setEditingTrunkID('');setTrunkName('');setProvider('twilio');setSipDomain('');setOutboundProxy('');setAuthType('ip_acl');setAuthUsername('');setPassword('')}
  const editTrunk=(trunk:SIPTrunkItem)=>{setView('trunks');setEditingTrunkID(trunk.id);setTrunkName(trunk.name);setProvider(trunk.provider);setSipDomain(trunk.sipDomain);setOutboundProxy(trunk.outboundProxy);setAuthType(trunk.authType);setAuthUsername(trunk.authUsername||'');setPassword('');setNotice('Enter a new password only if you want to rotate the stored SIP credential.')}
  const saveTrunk=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setBusy(true);setError('');setNotice('')
    try{
      const payload={name:trunkName,provider,sipDomain,outboundProxy,authType,authUsername:authType==='credentials'?authUsername:'',password:authType==='credentials'?password:''}
      const response=await fetch(editingTrunkID?`/v1/sip-trunks/${editingTrunkID}`:'/v1/sip-trunks',{method:editingTrunkID?'PUT':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
      if(!response.ok)throw new Error((await response.text()).trim()||'Could not save SIP trunk.')
      resetTrunkForm();setNotice('SIP trunk saved. It remains pending until Asterisk Realtime projection is configured.');await queryClient.invalidateQueries({queryKey:['sipTrunks']})
    }catch(e){setError(e instanceof Error?e.message:'Could not save SIP trunk.')}finally{setBusy(false)}
  }
  const deleteTrunk=async(id:string)=>{
    if(!window.confirm('Delete this SIP trunk configuration?'))return
    setBusy(true);setError('');setNotice('')
    try{const response=await fetch(`/v1/sip-trunks/${id}`,{method:'DELETE',credentials:'same-origin'});if(!response.ok)throw new Error('Could not delete SIP trunk.');if(editingTrunkID===id)resetTrunkForm();await queryClient.invalidateQueries({queryKey:['sipTrunks']})}catch(e){setError(e instanceof Error?e.message:'Could not delete SIP trunk.')}finally{setBusy(false)}
  }

  return <section className="py-8">
    <p className="text-sm font-medium text-connected">Configuration</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Extensions</h1><p className="mt-2 max-w-2xl text-sm text-muted-foreground">Manage internal phone extensions and external SIP connections. SIP trunks connect EchoPBX to a carrier or SIP domain and are not assigned to users.</p>
    {(error||extensionsQuery.error||trunksQuery.error)&&<p role="alert" className="mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error||extensionsQuery.error?.message||trunksQuery.error?.message}</p>}{notice&&<p role="status" className="mt-5 rounded-lg border border-connected/30 bg-connected/5 p-3 text-sm text-connected">{notice}</p>}
    <Tabs value={view} onValueChange={value=>{setView(value as 'internal'|'trunks');setError('');setNotice('')}}>
      <TabsList aria-label="Extension configuration">
        <TabsTrigger value="internal">Internal extensions</TabsTrigger>
        <TabsTrigger value="trunks">SIP trunks</TabsTrigger>
      </TabsList>
      <TabsContent value="internal" className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <Card className="shadow-none"><CardHeader><CardTitle className="text-base">Internal extensions</CardTitle><CardDescription>Internal endpoints can be assigned to users after they are provisioned in Asterisk Realtime.</CardDescription></CardHeader><CardContent>
        <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead><tr className="border-b text-xs text-muted-foreground"><th className="pb-3 font-medium">Number</th><th className="pb-3 font-medium">Name</th><th className="pb-3 font-medium">Provisioning</th><th className="pb-3 text-right font-medium">Actions</th></tr></thead><tbody className="divide-y divide-border">{extensions.map(extension=><tr key={extension.id}><td className="py-3 font-mono">{extension.number}</td><td className="py-3">{extension.name}</td><td className="py-3"><Badge variant="outline" className={extension.provisioningState==='active'?'border-connected/30 text-connected':extension.provisioningState==='error'?'border-fault/30 text-fault':'text-muted-foreground'}>{extension.provisioningState||'active'}</Badge></td><td className="py-2 text-right"><div className="inline-flex items-center gap-2">{extension.provisioningState!=='active'&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>void provisionExtension(extension.id)}>Retry provisioning</Button>}<Link className="text-sm font-medium text-connected hover:underline" to={`/extensions/${extension.id}`}>Details</Link></div></td></tr>)}</tbody></table></div>
        {extensionsQuery.isPending&&<p className="py-6 text-sm text-muted-foreground">Loading extensions…</p>}
        {!extensions.length&&!extensionsQuery.isPending&&<p className="py-6 text-sm text-muted-foreground">No internal extensions yet.</p>}
      </CardContent></Card>
      <Card className="shadow-none"><CardHeader><CardTitle className="text-base">Create an internal extension</CardTitle><CardDescription>Choose a unique number and a clear display name.</CardDescription></CardHeader><CardContent>
        <form className="space-y-4" onSubmit={event=>void createExtension(event)}>
          <div><label htmlFor="new-extension-number" className="mb-2 block text-sm font-medium">Extension number</label><Input id="new-extension-number" value={number} onChange={event=>setNumber(event.target.value.replace(/\D/g,'').slice(0,12))} inputMode="numeric" placeholder="1001" required minLength={2}/></div>
          <div><label htmlFor="new-extension-name" className="mb-2 block text-sm font-medium">Display name</label><Input id="new-extension-name" value={extensionName} onChange={event=>setExtensionName(event.target.value)} placeholder="Front desk" required maxLength={100}/></div>
          <Button className="w-full" disabled={busy||number.length<2||!extensionName.trim()}>{busy?'Creating…':'Create extension'}</Button>
          <p className="text-xs leading-5 text-muted-foreground">SIP credentials are generated automatically. Extensions stay unavailable to the web phone until Asterisk Realtime provisioning succeeds.</p>
        </form>
      </CardContent></Card>
      </TabsContent>
      <TabsContent value="trunks" className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
      <Card className="shadow-none"><CardHeader><CardTitle className="text-base">Carrier SIP domains</CardTitle><CardDescription>Configure Twilio SIP Domains or another SIP provider. Credentials are encrypted and never returned to the browser.</CardDescription></CardHeader><CardContent>
        <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead><tr className="border-b text-xs text-muted-foreground"><th className="pb-3 font-medium">Name</th><th className="pb-3 font-medium">SIP domain</th><th className="pb-3 font-medium">Auth</th><th className="pb-3 font-medium">State</th><th className="pb-3 text-right font-medium">Actions</th></tr></thead><tbody className="divide-y divide-border">{trunks.map(trunk=><tr key={trunk.id}><td className="py-3"><span className="font-medium">{trunk.name}</span><span className="ml-2 text-xs uppercase text-muted-foreground">{trunk.provider}</span></td><td className="py-3 font-mono text-xs">{trunk.sipDomain}</td><td className="py-3 text-muted-foreground">{trunk.authType==='ip_acl'?'IP allowlist':trunk.hasCredentials?'Credentials set':'Credentials missing'}</td><td className="py-3"><Badge variant="outline">{trunk.provisioningState}</Badge></td><td className="py-3 text-right"><Button size="sm" variant="ghost" disabled={busy} onClick={()=>editTrunk(trunk)}>Edit</Button><Button size="sm" variant="ghost" className="text-fault" disabled={busy} onClick={()=>void deleteTrunk(trunk.id)}>Delete</Button></td></tr>)}</tbody></table></div>
        {trunksQuery.isPending&&<p className="py-6 text-sm text-muted-foreground">Loading SIP trunks…</p>}
        {!trunks.length&&!trunksQuery.isPending&&<p className="py-6 text-sm text-muted-foreground">No SIP trunk configured yet.</p>}
      </CardContent></Card>
      <Card className="shadow-none"><CardHeader><CardTitle className="text-base">{editingTrunkID?'Edit SIP trunk':'Add a SIP trunk'}</CardTitle><CardDescription>Use the domain provided by your carrier, such as a Twilio SIP Domain.</CardDescription></CardHeader><CardContent>
        <form className="space-y-4" onSubmit={event=>void saveTrunk(event)}>
          <div><label htmlFor="trunk-name" className="mb-2 block text-sm font-medium">Connection name</label><Input id="trunk-name" value={trunkName} onChange={event=>setTrunkName(event.target.value)} placeholder="Twilio Support" required maxLength={100}/></div>
          <div><label htmlFor="trunk-provider" className="mb-2 block text-sm font-medium">Provider</label><Select value={provider} onValueChange={value=>setProvider(value as 'generic'|'twilio')}><SelectTrigger id="trunk-provider" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="twilio">Twilio SIP Domain</SelectItem><SelectItem value="generic">Other SIP provider</SelectItem></SelectContent></Select></div>
      <div><label htmlFor="trunk-domain" className="mb-2 block text-sm font-medium">SIP domain</label><Input id="trunk-domain" value={sipDomain} onChange={event=>setSipDomain(event.target.value)} placeholder="example.sip.twilio.com" required autoComplete="off"/><p className="mt-1 text-xs text-muted-foreground">Enter a hostname only, without sip:, port, or path.</p></div>
          <div><label htmlFor="trunk-proxy" className="mb-2 block text-sm font-medium">Outbound proxy <span className="font-normal text-muted-foreground">(optional)</span></label><Input id="trunk-proxy" value={outboundProxy} onChange={event=>setOutboundProxy(event.target.value)} placeholder="proxy.example.com" autoComplete="off"/></div>
          <div><label htmlFor="trunk-auth" className="mb-2 block text-sm font-medium">Authentication</label><Select value={authType} onValueChange={value=>setAuthType(value as 'ip_acl'|'credentials')}><SelectTrigger id="trunk-auth" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ip_acl">IP allowlist</SelectItem><SelectItem value="credentials">Username and password</SelectItem></SelectContent></Select></div>
          {authType==='credentials'&&<><div><label htmlFor="trunk-username" className="mb-2 block text-sm font-medium">Authentication username</label><Input id="trunk-username" value={authUsername} onChange={event=>setAuthUsername(event.target.value)} required autoComplete="off"/></div><div><label htmlFor="trunk-password" className="mb-2 block text-sm font-medium">{editingTrunkID?'New password (optional)':'Password'}</label><Input id="trunk-password" type="password" value={password} onChange={event=>setPassword(event.target.value)} required={!editingTrunkID} autoComplete="new-password" minLength={12} placeholder={editingTrunkID?'Leave blank to keep current password':'12 or more characters'}/></div></>}
          <div className="flex gap-2"><Button className="flex-1" disabled={busy||!trunkName.trim()||!sipDomain.trim()||authType==='credentials'&&(!authUsername.trim()||!editingTrunkID&&password.length<12)}>{busy?'Saving…':editingTrunkID?'Save trunk':'Create trunk'}</Button>{editingTrunkID&&<Button type="button" variant="outline" disabled={busy} onClick={resetTrunkForm}>Cancel</Button>}</div>
          <p className="text-xs leading-5 text-muted-foreground">A new trunk stays pending until its Asterisk Realtime projection and routing rules are configured.</p>
        </form>
      </CardContent></Card>
      </TabsContent>
    </Tabs>
  </section>
}

function ActiveCallBanner({ call, state, muted, message, onAnswer, onHangup, onToggleMute, onSendDTMF }: { call: CallInfo; state: PhoneState; muted: boolean; message: string; onAnswer: () => void; onHangup: () => void; onToggleMute: () => void; onSendDTMF: (tone: string) => Promise<void> }) {
  const [seconds, setSeconds] = useState(() => call.startedAt ? Math.floor((Date.now() - call.startedAt) / 1000) : 0)
  const [dtmfError, setDtmfError] = useState('')
  const [sentTones, setSentTones] = useState('')
  useEffect(() => {
    if (state !== 'in_call') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return
      const target = event.target
      if (target instanceof HTMLElement) {
        const tag = target.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return
      }
      if (!/^[0-9*#]$/.test(event.key)) return
      event.preventDefault()
      setDtmfError('')
      setSentTones(current => `${current}${event.key}`.slice(-16))
      playKeypadTone(event.key)
      void onSendDTMF(event.key).catch(error => setDtmfError(error instanceof Error ? error.message : 'Could not send DTMF'))
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onSendDTMF, state])
  useEffect(() => {
    if (!call.startedAt) return
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - call.startedAt!) / 1000)), 1000)
    return () => window.clearInterval(timer)
  }, [call.startedAt])
  const duration = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
  const label = state === 'ringing' ? 'Incoming call' : state === 'in_call' ? 'In call' : state === 'ending' ? 'Ending call' : state === 'reconnecting' ? 'Reconnecting' : state === 'error' ? 'Connection problem' : 'Calling'
  return (
    <section aria-live="polite" className="mb-5 flex flex-wrap items-center gap-3 rounded-xl bg-control-room px-4 py-3 text-white">
      <span className={`size-2 rounded-full ${state === 'ringing' ? 'motion-safe:animate-pulse bg-signal-amber' : 'bg-connected'}`} />
      <span className="font-medium">{label}</span>
      <span className="font-mono text-sm text-slate-300">{call.from} → {call.to}</span>
      {(message || dtmfError) && <span role="alert" className="basis-full text-xs text-red-100 sm:basis-auto">{dtmfError || message}</span>}
      {call.startedAt !== null && (
        <span className="ml-auto flex items-center gap-1.5 font-mono text-sm">
          <Clock3 className="size-4" />{duration}
        </span>
      )}
      <div className={`ml-auto flex items-center gap-2 ${call.startedAt !== null ? 'ml-0' : ''}`}>
        {state === 'ringing' ? (
          <Button size="sm" className="gap-2 bg-connected text-white hover:bg-connected/90" onClick={onAnswer}>
            <PhoneCall className="size-4" />Answer
          </Button>
        ) : state === 'in_call' ? (
          <Button variant="ghost" size="sm" className="gap-2 text-white hover:bg-white/10 hover:text-white" onClick={onToggleMute}>
            {muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}{muted ? 'Unmute' : 'Mute'}
          </Button>
        ) : null}
        <Button variant="destructive" size="sm" className="gap-2" onClick={onHangup} disabled={state === 'ending'}>
          <PhoneOff className="size-4" />{state === 'ringing' ? 'Decline' : 'End call'}
        </Button>
      </div>
      {state === 'in_call' && (
        <div className="basis-full border-t border-white/10 pt-3" aria-label="In-call DTMF keypad">
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <p className="text-xs text-slate-300">Send a tone. Type 0–9, *, or #.</p>
            <p className="min-h-4 font-mono text-sm tracking-[0.2em] text-white" aria-live="polite">{sentTones || ' '}</p>
          </div>
          <div className="grid max-w-xs grid-cols-3 gap-2">
            {keys.map(([digit, letters]) => (
              <Button key={digit} type="button" variant="ghost" aria-label={`Send ${digit}`} onClick={() => { setDtmfError(''); setSentTones(current => `${current}${digit}`.slice(-16)); playKeypadTone(digit); void onSendDTMF(digit).catch(error => setDtmfError(error instanceof Error ? error.message : 'Could not send DTMF')) }} className="h-[52px] flex-col gap-0 rounded-xl bg-white/[0.06] text-white hover:bg-white/[0.14]">
                <span className="font-mono text-lg leading-5">{digit}</span>
                <span className="min-h-3 text-[8px] tracking-[0.16em] text-slate-400">{letters}</span>
              </Button>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

/** Local audible feedback only; network DTMF is sent separately over SIP/RTP. */
function playKeypadTone(digit: string): void {
  const frequencies: Record<string, [number, number]> = {
    '1': [697, 1209], '2': [697, 1336], '3': [697, 1477],
    '4': [770, 1209], '5': [770, 1336], '6': [770, 1477],
    '7': [852, 1209], '8': [852, 1336], '9': [852, 1477],
    '*': [941, 1209], '0': [941, 1336], '#': [941, 1477],
  }
  if (!frequencies[digit]) return
  const AudioContextClass = window.AudioContext
  if (!AudioContextClass) return
  try {
    const context = new AudioContextClass()
    void context.resume()
    const gain = context.createGain()
    gain.gain.value = 0.08
    gain.connect(context.destination)
    for (const frequency of frequencies[digit]) {
      const oscillator = context.createOscillator()
      oscillator.frequency.value = frequency
      oscillator.connect(gain)
      oscillator.start()
      oscillator.stop(context.currentTime + 0.12)
    }
    window.setTimeout(() => { void context.close() }, 200)
  } catch { /* local feedback must never prevent network DTMF from being sent */ }
}

function PhoneDock({ number, setNumber, appendDigit, phoneState, phoneMessage, extension, registeredExtensions, onSelectExtension, onCall, canPlaceCalls }: { number: string; setNumber: (value: string) => void; appendDigit: (digit: string) => void; phoneState: PhoneState; phoneMessage: string; extension: ExtensionItem; registeredExtensions: ExtensionItem[]; onSelectExtension: (id: string) => void; onCall: (extension: ExtensionItem, destination: string) => Promise<void>; canPlaceCalls: boolean }) {
  const [dialError,setDialError]=useState('')
  const busy=['connecting','reconnecting','registering','calling','ringing','ending'].includes(phoneState)
  const statusLabel=phoneState==='registered'?'Ready':phoneState==='in_call'?'In call':phoneState==='offline'?'Offline':phoneState==='error'?'Unavailable':phoneState[0].toUpperCase()+phoneState.slice(1)
  return (
    <Card className="phone-dock sticky top-6 overflow-hidden border-0 bg-panel-slate text-white shadow-lg shadow-slate-900/10">
      <CardHeader className="pb-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base text-white">Web phone</CardTitle>
            <CardDescription className="mt-1 text-slate-300">{registeredExtensions.length > 1 ? 'Choose a registered line.' : `${extension.number} · ${extension.name}`}</CardDescription>
          </div>
          <Badge className="border border-white/10 bg-white/10 text-slate-200">{statusLabel}</Badge>
        </div>
        {(phoneMessage||dialError)&&<p role="alert" className="rounded-lg border border-red-300/20 bg-red-500/10 p-2.5 text-xs leading-5 text-red-100">{dialError||phoneMessage}</p>}
      </CardHeader>
      <CardContent className="space-y-4">
        {registeredExtensions.length > 1 && <div>
          <label htmlFor="registered-line" className="mb-2 block text-xs font-medium text-slate-300">Registered line</label>
          <Select value={extension.id} onValueChange={onSelectExtension}>
            <SelectTrigger id="registered-line" className="h-10 w-full rounded-xl border-white/15 bg-white/5 text-slate-200 focus-visible:border-signal-amber focus-visible:ring-signal-amber"><SelectValue /></SelectTrigger>
            <SelectContent align="start" className="border-white/10 bg-panel-slate text-white">{registeredExtensions.map(item => <SelectItem key={item.id} value={item.id} className="focus:bg-white/10 focus:text-white">{item.number} · {item.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>}
        <div className="relative">
          <label htmlFor="dial-number" className="sr-only">Phone number to call</label>
          <Input
            id="dial-number"
            inputMode="tel"
            autoComplete="tel"
            placeholder="Enter a number"
            value={number}
            onChange={(event) => setNumber(event.target.value.replace(/[^\d+*#() -]/g, '').slice(0, 32))}
            className="h-12 border-white/15 bg-white/5 pr-11 font-mono text-lg text-white placeholder:text-slate-400 focus-visible:ring-signal-amber"
          />
          <Button type="button" variant="ghost" size="icon" aria-label="Delete last digit" disabled={!number} onClick={() => setNumber(number.slice(0, -1))} className="absolute right-1 top-1 size-10 text-slate-300 hover:bg-white/10 hover:text-white">
            <Delete />
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-2" aria-label="Dial keypad">
          {keys.map(([digit, letters]) => (
            <Button key={digit} type="button" variant="ghost" onClick={() => appendDigit(digit)} className="h-[54px] flex-col gap-0 rounded-xl bg-white/[0.06] text-white hover:bg-white/[0.12]">
              <span className="font-mono text-lg leading-5">{digit}</span>
              <span className="min-h-3 text-[8px] tracking-[0.16em] text-slate-400">{letters}</span>
            </Button>
          ))}
        </div>
        <Button type="button" disabled={!canPlaceCalls||!number.trim()||busy||phoneState==='in_call'} onClick={()=>{setDialError('');void onCall(extension,number).catch((error)=>setDialError(error instanceof Error?error.message:'Could not start call'))}} className="h-11 w-full gap-2 bg-signal-amber text-control-room hover:bg-signal-amber/90 disabled:bg-white/10 disabled:text-slate-400">
            <PhoneCall className="size-4" /> Call
        </Button>
        <p className="text-center text-xs leading-5 text-slate-300">Type a number or use the keypad. During a call, tones are sent from the banner above.</p>
      </CardContent>
    </Card>
  )
}

function VoiceDialog({ open, onOpenChange, extensions, registeredExtensionIDs, phoneStates, phoneMessages, loading, error, onRegister, onUnregister, onOpenPhone }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  extensions: ExtensionItem[]
  registeredExtensionIDs: string[]
  phoneStates: Record<string, PhoneState>
  phoneMessages: Record<string, string>
  loading: boolean
  error: string
  onRegister: (extension: ExtensionItem) => Promise<void>
  onUnregister: (extension: ExtensionItem) => Promise<void>
  onOpenPhone: () => void
}) {
  const [busyIDs, setBusyIDs] = useState<string[]>([])
  const [actionError, setActionError] = useState('')
  const run = async (extension: ExtensionItem, action: () => Promise<void>) => {
    setBusyIDs(current => [...current, extension.id])
    setActionError('')
    try { await action() }
    catch (failure) { setActionError(failure instanceof Error ? failure.message : 'Voice action failed.') }
    finally { setBusyIDs(current => current.filter(id => id !== extension.id)) }
  }
  return <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent side="top" className="!inset-x-auto !left-1/2 !right-auto !top-1/2 !bottom-auto !h-auto !max-h-[85vh] !w-[calc(100%-2rem)] !max-w-lg !-translate-x-1/2 !-translate-y-1/2 overflow-y-auto rounded-2xl border border-border bg-background p-0 shadow-2xl">
      <SheetHeader className="border-b border-border pr-14">
        <SheetTitle>Voice</SheetTitle>
        <SheetDescription>Manage browser registrations for your assigned lines. Register multiple extensions independently; open the phone when a line is ready.</SheetDescription>
      </SheetHeader>
      <div className="space-y-5 p-6">
        {(error || actionError) && <p role="alert" className="rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{actionError || error}</p>}
        <section aria-labelledby="voice-lines-title">
          <div className="mb-3 flex items-center justify-between"><h3 id="voice-lines-title" className="text-sm font-semibold">Extensions</h3><span className="text-xs text-muted-foreground">{registeredExtensionIDs.length} registered</span></div>
          {loading ? <p className="text-sm text-muted-foreground">Loading assigned extensions…</p> : extensions.length ? <ul className="divide-y divide-border rounded-xl border border-border">
            {extensions.map(extension => {
              const state = phoneStates[extension.id] ?? 'offline'
              const isRegistered = registeredExtensionIDs.includes(extension.id) && !['offline','error'].includes(state)
              const busy = busyIDs.includes(extension.id) || ['connecting','registering','reconnecting'].includes(state)
              return <li key={extension.id} className="flex flex-wrap items-center gap-3 p-3">
                <span className={`size-2 shrink-0 rounded-full ${isRegistered ? 'bg-connected' : state === 'error' ? 'bg-fault' : 'bg-muted-foreground/35'}`} />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{extension.number} · {extension.name}</span><span className="text-xs capitalize text-muted-foreground">{isRegistered ? 'Ready' : state === 'offline' ? 'Not registered' : state}</span>{phoneMessages[extension.id] && state === 'error' && <span className="mt-1 block text-xs text-fault">{phoneMessages[extension.id]}</span>}</span>
                {isRegistered
                  ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(extension, () => onUnregister(extension))}>Unregister</Button>
                  : <Button size="sm" disabled={busy} onClick={() => void run(extension, () => onRegister(extension))}>{busy ? 'Registering…' : 'Register'}</Button>}
              </li>
            })}
          </ul> : <p className="rounded-xl border border-dashed border-border p-4 text-sm leading-6 text-muted-foreground">No provisioned extensions are assigned to your account yet. Ask an administrator to assign one.</p>}
        </section>
        <section aria-labelledby="voice-queues-title" className="rounded-xl border border-dashed border-border p-4">
          <h3 id="voice-queues-title" className="text-sm font-semibold">Queues</h3>
          <p className="mt-1 text-sm text-muted-foreground">Queue sign-in will be available here when queue management is added.</p>
        </section>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          {registeredExtensionIDs.length > 0 && <Button type="button" onClick={onOpenPhone}><Phone className="mr-2 size-4" />Open phone</Button>}
        </div>
      </div>
    </SheetContent>
  </Sheet>
}

export default App
