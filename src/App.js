import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router';
import { Activity, ArrowUpRight, AudioLines, Delete, CircleHelp, Headphones, PhoneCall, Phone, PhoneOff, Mic, MicOff, Clock3, LogOut, } from 'lucide-react';
import { AppSidebar } from '@/components/app-sidebar';
import { LoginPage } from '@/LoginPage';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { EchoSoftphone } from '@/lib/softphone';
import { useQuery, useQueryClient } from '@tanstack/react-query';
const keys = [
    ['1', ''], ['2', 'ABC'], ['3', 'DEF'],
    ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'],
    ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'],
    ['*', ''], ['0', '+'], ['#', ''],
];
function App() {
    const location = useLocation();
    const [status, setStatus] = useState(null);
    const [loadState, setLoadState] = useState('loading');
    const [updatedAt, setUpdatedAt] = useState(null);
    const [number, setNumber] = useState('');
    const [phoneOpen, setPhoneOpen] = useState(false);
    const [voiceOpen, setVoiceOpen] = useState(false);
    const [call, setCall] = useState(null);
    const [phoneStates, setPhoneStates] = useState({});
    const [phoneMessages, setPhoneMessages] = useState({});
    const [muted, setMuted] = useState(false);
    const [registeredExtensionIDs, setRegisteredExtensionIDs] = useState([]);
    const [selectedExtensionID, setSelectedExtensionID] = useState('');
    const [callExtensionID, setCallExtensionID] = useState('');
    const softphones = useRef(new Map());
    const [authenticated, setAuthenticated] = useState(null);
    const assignedExtensionsQuery = useQuery({
        queryKey: ['myExtensions'],
        enabled: authenticated === true,
        queryFn: async () => {
            const response = await fetch('/v1/me/extensions', { credentials: 'same-origin', cache: 'no-store' });
            if (!response.ok)
                throw new Error('Could not load your assigned extensions.');
            return response.json();
        },
    });
    const assignedExtensions = assignedExtensionsQuery.data ?? [];
    const provisionedExtensions = useMemo(() => assignedExtensions.filter(extension => extension.provisioningState !== 'pending' && extension.provisioningState !== 'error'), [assignedExtensions]);
    const registeredExtensions = assignedExtensions.filter(extension => registeredExtensionIDs.includes(extension.id));
    const selectedExtension = registeredExtensions.find(extension => extension.id === selectedExtensionID) ?? registeredExtensions[0];
    const phoneReady = registeredExtensions.length > 0;
    const phoneState = selectedExtension ? phoneStates[selectedExtension.id] ?? 'offline' : 'offline';
    const phoneMessage = selectedExtension ? phoneMessages[selectedExtension.id] ?? '' : '';
    const callState = callExtensionID ? phoneStates[callExtensionID] ?? 'offline' : 'offline';
    useEffect(() => {
        let active = true;
        fetch('/v1/auth/me', { credentials: 'same-origin', cache: 'no-store' })
            .then((response) => { if (active)
            setAuthenticated(response.ok); })
            .catch(() => { if (active)
            setAuthenticated(false); });
        return () => { active = false; };
    }, []);
    useEffect(() => {
        let active = true;
        const refresh = async () => {
            try {
                const response = await fetch('/v1/dev/status', { cache: 'no-store' });
                if (!response.ok)
                    throw new Error(`Backend returned ${response.status}`);
                const body = (await response.json());
                if (active) {
                    setStatus(body);
                    setLoadState('online');
                    setUpdatedAt(new Date());
                }
            }
            catch {
                if (active) {
                    setLoadState('offline');
                    setStatus(null);
                }
            }
        };
        void refresh();
        const timer = window.setInterval(refresh, 3000);
        return () => {
            active = false;
            window.clearInterval(timer);
        };
    }, []);
    const ari = status?.asterisk_ari;
    const database = status?.database;
    const ariConnected = ari?.state === 'connected';
    const appendDigit = (digit) => setNumber((current) => `${current}${digit}`.slice(0, 32));
    const getSoftphone = (extension) => {
        let client = softphones.current.get(extension.id);
        if (!client) {
            client = new EchoSoftphone((state, message) => {
                setPhoneStates(current => ({ ...current, [extension.id]: state }));
                setPhoneMessages(current => ({ ...current, [extension.id]: message ?? '' }));
            }, (activeCall) => {
                setCall(activeCall);
                setCallExtensionID(activeCall ? extension.id : '');
                if (!activeCall)
                    setMuted(false);
            });
            softphones.current.set(extension.id, client);
        }
        return client;
    };
    const connectExtension = async (extension) => {
        setPhoneMessages(current => ({ ...current, [extension.id]: '' }));
        try {
            if (registeredExtensionIDs.includes(extension.id) && phoneStates[extension.id] === 'registered')
                return;
            const response = await fetch(`/v1/me/extensions/${extension.id}/softphone`, { credentials: 'same-origin', cache: 'no-store' });
            if (!response.ok) {
                const detail = (await response.text()).trim();
                throw new Error(detail || `Phone setup failed (${response.status})`);
            }
            const credentials = await response.json();
            await getSoftphone(extension).register(credentials, extension.number);
            setRegisteredExtensionIDs(current => current.includes(extension.id) ? current : [...current, extension.id]);
            setSelectedExtensionID(extension.id);
            setPhoneMessages(current => ({ ...current, [extension.id]: `Extension ${extension.number} is registered and ready.` }));
        }
        catch (error) {
            setRegisteredExtensionIDs(current => current.filter(id => id !== extension.id));
            setPhoneMessages(current => ({ ...current, [extension.id]: error instanceof Error ? error.message : 'Could not register extension' }));
            throw error;
        }
    };
    const disconnectExtension = async (extension) => {
        await softphones.current.get(extension.id)?.disconnect();
        softphones.current.delete(extension.id);
        setRegisteredExtensionIDs(current => current.filter(id => id !== extension.id));
        setPhoneStates(current => ({ ...current, [extension.id]: 'offline' }));
        setPhoneMessages(current => ({ ...current, [extension.id]: '' }));
        if (selectedExtensionID === extension.id) {
            setSelectedExtensionID(registeredExtensions.find(item => item.id !== extension.id)?.id ?? '');
        }
    };
    const startCall = async (extension, destination) => {
        setPhoneMessages(current => ({ ...current, [extension.id]: '' }));
        try {
            if (!registeredExtensionIDs.includes(extension.id) || phoneStates[extension.id] !== 'registered') {
                throw new Error('Register this extension before placing a call.');
            }
            await softphones.current.get(extension.id)?.call(destination, extension.number);
        }
        catch (error) {
            setPhoneMessages(current => ({ ...current, [extension.id]: error instanceof Error ? error.message : 'Could not start call' }));
        }
    };
    const hangup = () => { void softphones.current.get(callExtensionID)?.hangup().catch((error) => setPhoneMessages(current => ({ ...current, [callExtensionID]: error instanceof Error ? error.message : 'Could not end call' }))); };
    const answer = () => { void softphones.current.get(callExtensionID)?.answer().catch((error) => setPhoneMessages(current => ({ ...current, [callExtensionID]: error instanceof Error ? error.message : 'Could not answer call' }))); };
    const toggleMute = () => { const next = !muted; void softphones.current.get(callExtensionID)?.setMuted(next).then(() => setMuted(next)).catch((error) => setPhoneMessages(current => ({ ...current, [callExtensionID]: error instanceof Error ? error.message : 'Could not change microphone' }))); };
    const signOut = () => {
        // Logout must not be held hostage by a slow SIP unregister/network timeout.
        for (const client of softphones.current.values()) {
            try {
                void client.disconnect().catch(() => undefined);
            }
            catch { /* Continue logging out. */ }
        }
        softphones.current.clear();
        // A top-level same-origin navigation is more reliable across browsers than
        // submitting a dynamically-created form, and lets the Gateway redirect to Keycloak.
        window.location.assign('/v1/auth/logout');
    };
    useEffect(() => () => { for (const client of softphones.current.values())
        void client.disconnect(); }, []);
    if (location.pathname === '/login') {
        if (authenticated === null)
            return _jsx("div", { className: "grid min-h-svh place-items-center text-sm text-muted-foreground", children: "Checking your session\u2026" });
        if (authenticated)
            return _jsx(Navigate, { to: "/", replace: true });
        return _jsx(LoginPage, { onLoginSuccess: () => setAuthenticated(true) });
    }
    if (authenticated === null)
        return _jsx("div", { className: "grid min-h-svh place-items-center text-sm text-muted-foreground", children: "Checking your session\u2026" });
    if (!authenticated)
        return _jsx(Navigate, { to: "/login", replace: true });
    return (_jsx(TooltipProvider, { children: _jsxs(SidebarProvider, { defaultOpen: true, children: [_jsx(AppSidebar, { onLogout: signOut }), _jsx(SidebarInset, { className: "min-h-svh bg-background", children: _jsxs("main", { className: "min-h-svh px-5 pb-8 sm:px-8 lg:px-10", children: [_jsxs("header", { className: "flex h-[68px] items-center justify-between border-b border-border", children: [_jsxs("div", { className: "flex items-center gap-3 text-sm text-muted-foreground", children: [_jsx(SidebarTrigger, { className: "md:hidden", "aria-label": "Open navigation" }), _jsx("span", { className: "font-medium text-foreground", children: "EchoPBX" }), _jsx("span", { children: "/" }), _jsx("span", { children: "Call desk" })] }), _jsxs("div", { className: "flex items-center gap-3", children: [_jsxs("div", { className: "hidden items-center gap-2 text-xs text-muted-foreground sm:flex", "aria-live": "polite", children: [_jsx("span", { className: `size-2 rounded-full ${loadState === 'online' ? 'bg-connected' : loadState === 'offline' ? 'bg-fault' : 'bg-signal-amber'}` }), loadState === 'online' ? 'Live status' : loadState === 'offline' ? 'Backend unavailable' : 'Connecting', updatedAt && _jsx("span", { className: "font-mono text-[11px]", children: updatedAt.toLocaleTimeString() })] }), _jsxs(Button, { variant: "ghost", size: "sm", className: "gap-2 text-muted-foreground", onClick: () => setVoiceOpen(true), children: [_jsx(AudioLines, { className: "size-4" }), _jsx("span", { children: "Voice" }), _jsx("span", { className: `size-2 rounded-full ${phoneReady ? 'bg-connected' : 'bg-muted-foreground/40'}` })] }), phoneReady && _jsxs(Button, { variant: "outline", size: "sm", className: "gap-2", onClick: () => setPhoneOpen(true), children: [_jsx(Phone, { className: "size-4" }), _jsx("span", { className: "hidden sm:inline", children: "Phone" })] }), _jsx(Sheet, { open: phoneOpen && phoneReady, onOpenChange: setPhoneOpen, children: _jsxs(SheetContent, { className: "w-full overflow-y-auto border-0 bg-transparent p-3 sm:max-w-[390px]", children: [_jsxs(SheetHeader, { className: "sr-only", children: [_jsx(SheetTitle, { children: "Softphone" }), _jsx(SheetDescription, { children: "Place a call using a registered extension." })] }), selectedExtension && _jsx(PhoneDock, { number: number, setNumber: setNumber, appendDigit: appendDigit, phoneState: phoneState, phoneMessage: phoneMessage, extension: selectedExtension, registeredExtensions: registeredExtensions, onSelectExtension: setSelectedExtensionID, onCall: startCall })] }) }), _jsx(VoiceDialog, { open: voiceOpen, onOpenChange: setVoiceOpen, extensions: provisionedExtensions, registeredExtensionIDs: registeredExtensionIDs, phoneStates: phoneStates, phoneMessages: phoneMessages, loading: assignedExtensionsQuery.isPending, error: assignedExtensionsQuery.error?.message ?? '', onRegister: connectExtension, onUnregister: disconnectExtension, onOpenPhone: () => { setVoiceOpen(false); setPhoneOpen(true); } }), _jsx(Button, { type: "button", variant: "ghost", size: "icon", "aria-label": "Sign out", title: "Sign out", onClick: signOut, children: _jsx(LogOut, { className: "size-4" }) })] })] }), call && _jsx(ActiveCallBanner, { call: call, state: callState, muted: muted, message: callExtensionID ? phoneMessages[callExtensionID] ?? '' : '', onAnswer: answer, onHangup: hangup, onToggleMute: toggleMute }), _jsxs(Routes, { children: [_jsx(Route, { path: "/", element: _jsxs(_Fragment, { children: [_jsxs("section", { className: "flex flex-col justify-between gap-5 py-8 sm:flex-row sm:items-end", children: [_jsxs("div", { children: [_jsx("p", { className: "mb-2 text-sm font-medium text-connected", children: "Operator workspace" }), _jsx("h1", { className: "text-3xl font-semibold tracking-tight sm:text-4xl", children: "Your call desk" }), _jsx("p", { className: "mt-2 max-w-xl text-sm text-muted-foreground", children: "A clear line to your team and customers." })] }), _jsxs("div", { className: "flex items-center gap-2 text-xs text-muted-foreground", children: [_jsx(Activity, { className: "size-4", "aria-hidden": "true" }), _jsx("span", { children: ariConnected ? 'Asterisk is ready' : 'Checking Asterisk connection' })] })] }), _jsxs("div", { className: "grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_340px]", children: [_jsxs("div", { className: "space-y-7", children: [_jsxs("section", { className: "relative overflow-hidden rounded-2xl bg-control-room px-6 py-7 text-white sm:px-8 sm:py-9", "aria-labelledby": "connection-title", children: [_jsx("div", { className: "absolute -right-20 -top-28 size-80 rounded-full border border-white/[0.07] shadow-[0_0_0_32px_rgba(255,255,255,0.02),0_0_0_64px_rgba(255,255,255,0.015)]", "aria-hidden": "true" }), _jsxs("div", { className: "relative flex flex-col justify-between gap-7 md:flex-row md:items-end", children: [_jsxs("div", { className: "max-w-lg", children: [_jsxs(Badge, { className: `mb-4 border-0 ${ariConnected ? 'bg-connected/20 text-emerald-200' : 'bg-signal-amber/20 text-amber-100'}`, children: [_jsx("span", { className: `mr-1.5 size-1.5 rounded-full ${ariConnected ? 'bg-emerald-300' : 'bg-signal-amber'}` }), loadState === 'offline' ? 'Gateway offline' : ariConnected ? 'Asterisk connected' : 'Asterisk connection pending'] }), _jsx("h2", { id: "connection-title", className: "text-2xl font-semibold tracking-tight sm:text-[28px]", children: loadState === 'offline' ? 'Start the EchoPBX gateway' : ariConnected ? 'Ready when you are.' : 'Connecting your phone system.' }), _jsx("p", { className: "mt-3 max-w-md text-sm leading-6 text-slate-300", children: loadState === 'offline'
                                                                                                ? 'Start the gateway to view live system status.'
                                                                                                : ariConnected
                                                                                                    ? 'The gateway is listening to Asterisk events. Open Phone to register an assigned extension; browser calls require SIP-over-WSS and TURN to be configured.'
                                                                                                    : 'The console will update automatically when the ARI link is available.' })] }), _jsxs("div", { className: "flex gap-8 border-t border-white/15 pt-5 md:border-l md:border-t-0 md:pl-7 md:pt-0", children: [_jsx(Stat, { label: "ARI events", value: ari?.event_count ?? '—' }), _jsx(Stat, { label: "Last event", value: ari?.last_event ? new Date(ari.last_event).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'No events', mono: true })] })] })] }), _jsxs("section", { "aria-labelledby": "systems-title", children: [_jsxs("div", { className: "mb-4 flex items-end justify-between", children: [_jsxs("div", { children: [_jsx("h2", { id: "systems-title", className: "text-lg font-semibold tracking-tight", children: "System connections" }), _jsx("p", { className: "mt-1 text-sm text-muted-foreground", children: "Private links used by the EchoPBX gateway." })] }), _jsx("span", { className: "text-xs text-muted-foreground", children: "Refreshes every 3 seconds" })] }), _jsxs("div", { className: "grid gap-3 md:grid-cols-2 xl:grid-cols-3", children: [_jsx(ConnectionCard, { title: "Asterisk ARI", description: "Gateway event connection", state: ari?.state ?? 'unknown', method: "Read-only account", icon: _jsx(AudioLines, { className: "size-4" }) }), _jsx(ConnectionCard, { title: "EchoPBX database", description: "Application configuration store", state: database?.state ?? 'unknown', method: "Read-only SELECT 1 probe", icon: _jsx(Activity, { className: "size-4" }) }), _jsx(ConnectionCard, { title: "Asterisk Realtime", description: "PJSIP and internal dialplan projection", state: status?.asterisk_realtime?.state ?? 'unknown', method: "Separate projection database", detail: status?.asterisk_realtime?.last_error, icon: _jsx(Activity, { className: "size-4" }) })] })] }), _jsxs(Card, { className: "border-border/80 shadow-none", children: [_jsxs(CardHeader, { className: "flex-row items-start justify-between space-y-0", children: [_jsxs("div", { children: [_jsx(CardTitle, { className: "text-base", children: "Recent calls" }), _jsx(CardDescription, { className: "mt-1", children: "Calls will appear here after call control is enabled." })] }), _jsx(Button, { variant: "ghost", size: "icon", "aria-label": "Recent call help", title: "Recent call help", children: _jsx(CircleHelp, {}) })] }), _jsx(CardContent, { children: _jsxs("div", { className: "flex min-h-24 items-center gap-4 border-t border-border pt-5 text-sm text-muted-foreground", children: [_jsx("div", { className: "grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-secondary-foreground", children: _jsx(Headphones, { className: "size-5" }) }), _jsxs("div", { children: [_jsx("p", { className: "font-medium text-foreground", children: "No calls yet" }), _jsx("p", { className: "mt-1", children: "Set up a user extension to start using the web phone." })] }), _jsx(ArrowUpRight, { className: "ml-auto size-4", "aria-hidden": "true" })] }) })] })] }), _jsx("div", { className: "hidden xl:block", children: _jsx("p", { className: "rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground", children: "Open the phone from the top-right button. It stays available as you navigate." }) })] }), _jsxs("footer", { className: "mt-10 flex flex-wrap justify-between gap-2 border-t border-border pt-4 text-xs text-muted-foreground", children: [_jsx("span", { children: "EchoPBX development console" }), _jsx("span", { children: phoneState === 'registered' || phoneState === 'in_call' ? 'Browser phone connected' : 'Browser phone requires SIP-over-WSS and TURN configuration' })] })] }) }), _jsx(Route, { path: "/users", element: _jsx(UsersPage, {}) }), _jsx(Route, { path: "/users/:userID", element: _jsx(UserDetailRoute, {}) }), _jsx(Route, { path: "/extensions", element: _jsx(ExtensionsPage, {}) }), _jsx(Route, { path: "/extensions/:extensionID", element: _jsx(ExtensionDetailRoute, {}) }), _jsx(Route, { path: "/dialplan", element: _jsx(DialplanPage, {}) }), _jsx(Route, { path: "/history", element: _jsx(RouteScreen, { path: "/history" }) }), _jsx(Route, { path: "/settings", element: _jsx(RouteScreen, { path: "/settings" }) }), _jsx(Route, { path: "*", element: _jsx(RouteScreen, { path: location.pathname }) })] })] }) })] }) }));
}
function RouteScreen({ path }) {
    const pages = {
        '/history': { title: 'Call history', description: 'Call history will appear here when call control is connected.', action: 'View recent calls' },
        '/dialplan': { title: 'Dialplan', description: 'View and manage Asterisk Realtime dialplan rules from EchoPBX.', action: 'Dialplan entries will appear after Asterisk Realtime is configured.' },
        '/settings': { title: 'System settings', description: 'Configure integrations and telephony settings.', action: 'Settings are not available yet' },
    };
    const page = pages[path] ?? { title: 'Not found', description: 'This screen is not available.', action: 'Return to call desk' };
    return _jsxs("section", { className: "py-10", children: [_jsx("p", { className: "text-sm font-medium text-connected", children: "EchoPBX workspace" }), _jsx("h1", { className: "mt-2 text-3xl font-semibold tracking-tight", children: page.title }), _jsx("p", { className: "mt-3 max-w-xl text-sm text-muted-foreground", children: page.description }), _jsx("p", { className: "mt-8 rounded-xl border border-border bg-card p-5 text-sm", children: page.action }), _jsx(Link, { className: "mt-6 inline-block text-sm font-medium text-connected hover:underline", to: "/", children: "\u2190 Back to call desk" })] });
}
function DialplanPage() {
    const [rules, setRules] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const load = async () => {
        setLoading(true);
        setError('');
        try {
            const response = await fetch('/v1/dialplan', { credentials: 'same-origin', cache: 'no-store' });
            if (!response.ok)
                throw new Error(response.status === 503 ? 'Asterisk Realtime is not configured or available yet.' : 'You need an administrator account to view the dialplan.');
            setRules(await response.json());
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Could not load the dialplan.');
        }
        finally {
            setLoading(false);
        }
    };
    useEffect(() => { void load(); }, []);
    return _jsxs("section", { className: "py-8", children: [_jsx("p", { className: "text-sm font-medium text-connected", children: "Configuration" }), _jsxs("div", { className: "mt-2 flex flex-wrap items-end justify-between gap-4", children: [_jsxs("div", { children: [_jsx("h1", { className: "text-3xl font-semibold tracking-tight", children: "Dialplan" }), _jsx("p", { className: "mt-2 max-w-2xl text-sm text-muted-foreground", children: "EchoPBX-managed call routes from Asterisk Realtime. Other contexts and dialplan rules are not shown here." })] }), _jsx(Button, { variant: "outline", onClick: () => void load(), disabled: loading, children: loading ? 'Loading…' : 'Refresh' })] }), error && _jsx("p", { role: "alert", className: "mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault", children: error }), _jsxs(Card, { className: "mt-7 shadow-none", children: [_jsxs(CardHeader, { children: [_jsx(CardTitle, { className: "text-base", children: "Internal call routes" }), _jsxs(CardDescription, { children: [rules.length, " rule", rules.length === 1 ? '' : 's', " in EchoPBX-managed contexts."] })] }), _jsx(CardContent, { children: loading ? _jsx("p", { className: "py-5 text-sm text-muted-foreground", children: "Loading Asterisk Realtime rules\u2026" }) : rules.length ? _jsx("div", { className: "overflow-x-auto", children: _jsxs("table", { className: "w-full min-w-[700px] text-left text-sm", children: [_jsx("thead", { children: _jsxs("tr", { className: "border-b text-xs text-muted-foreground", children: [_jsx("th", { className: "pb-3 font-medium", children: "Context" }), _jsx("th", { className: "pb-3 font-medium", children: "Number" }), _jsx("th", { className: "pb-3 font-medium", children: "Priority" }), _jsx("th", { className: "pb-3 font-medium", children: "Action" }), _jsx("th", { className: "pb-3 font-medium", children: "Target" })] }) }), _jsx("tbody", { className: "divide-y divide-border", children: rules.map(rule => _jsxs("tr", { children: [_jsx("td", { className: "py-3 font-mono text-xs", children: rule.context }), _jsx("td", { className: "py-3 font-mono", children: rule.extension }), _jsx("td", { className: "py-3 tabular-nums", children: rule.priority }), _jsx("td", { className: "py-3", children: rule.app }), _jsx("td", { className: "py-3 font-mono text-xs", children: rule.appData })] }, rule.id)) })] }) }) : !error && _jsx("p", { className: "py-6 text-sm text-muted-foreground", children: "No EchoPBX call routes yet. Provision an internal extension to create its Realtime route." }) })] })] });
}
function UsersPage() {
    const [users, setUsers] = useState([]);
    const [error, setError] = useState('');
    useEffect(() => { let active = true; fetch('/v1/users', { credentials: 'same-origin' }).then(async (response) => { if (!response.ok)
        throw new Error('You need an administrator account to view users.'); const items = (await response.json()); if (active)
        setUsers(items); }).catch(e => { if (active)
        setError(e.message); }); return () => { active = false; }; }, []);
    return _jsxs("section", { className: "py-8", children: [_jsx("p", { className: "text-sm font-medium text-connected", children: "Configuration" }), _jsx("h1", { className: "mt-2 text-3xl font-semibold tracking-tight", children: "Users" }), _jsx("p", { className: "mt-2 text-sm text-muted-foreground", children: "Review active accounts and manage which extensions they can use." }), error && _jsx("p", { role: "alert", className: "mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault", children: error }), _jsxs(Card, { className: "mt-7 shadow-none", children: [_jsxs(CardHeader, { children: [_jsx(CardTitle, { className: "text-base", children: "Active users" }), _jsxs(CardDescription, { children: [users.length, " user", users.length === 1 ? '' : 's', " in this EchoPBX instance."] })] }), _jsxs(CardContent, { children: [_jsx("div", { className: "overflow-x-auto", children: _jsxs("table", { className: "w-full min-w-[620px] text-left text-sm", children: [_jsx("thead", { children: _jsxs("tr", { className: "border-b text-xs text-muted-foreground", children: [_jsx("th", { className: "pb-3 font-medium", children: "Name" }), _jsx("th", { className: "pb-3 font-medium", children: "Email" }), _jsx("th", { className: "pb-3 font-medium", children: "Role" }), _jsx("th", { className: "pb-3 text-right font-medium", children: "Actions" })] }) }), _jsx("tbody", { className: "divide-y divide-border", children: users.map(user => _jsxs("tr", { children: [_jsx("td", { className: "py-3 font-medium", children: user.name }), _jsx("td", { className: "py-3 text-muted-foreground", children: user.email }), _jsx("td", { className: "py-3 capitalize text-muted-foreground", children: user.role }), _jsx("td", { className: "py-3 text-right", children: _jsx(Link, { className: "font-medium text-connected hover:underline", to: `/users/${user.id}`, children: "View details" }) })] }, user.id)) })] }) }), !users.length && !error && _jsx("p", { className: "py-6 text-sm text-muted-foreground", children: "No active users found." })] })] })] });
}
function UserDetailRoute() {
    const { userID = '' } = useParams();
    return _jsx(UserDetailPage, { userID: userID });
}
function UserDetailPage({ userID }) {
    const [user, setUser] = useState(null);
    const [extensions, setExtensions] = useState([]);
    const [assigned, setAssigned] = useState([]);
    const [extensionID, setExtensionID] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const load = async () => {
        setError('');
        const [userResponse, extensionResponse, assignmentResponse] = await Promise.all([
            fetch(`/v1/users/${userID}`, { credentials: 'same-origin' }),
            fetch('/v1/extensions', { credentials: 'same-origin' }),
            fetch(`/v1/users/${userID}/extensions`, { credentials: 'same-origin' }),
        ]);
        if (userResponse.status === 404)
            throw new Error('This user was not found or is inactive.');
        if (!userResponse.ok || !extensionResponse.ok || !assignmentResponse.ok)
            throw new Error('You need an administrator account to view and manage this user.');
        const [nextUser, nextExtensions, nextAssigned] = await Promise.all([
            userResponse.json(),
            extensionResponse.json(),
            assignmentResponse.json(),
        ]);
        setUser(nextUser);
        setExtensions(nextExtensions);
        setAssigned(nextAssigned);
    };
    useEffect(() => {
        let active = true;
        setLoading(true);
        void load().catch((reason) => { if (active)
            setError(reason instanceof Error ? reason.message : 'Could not load user details.'); }).finally(() => { if (active)
            setLoading(false); });
        return () => { active = false; };
    }, [userID]);
    const updateAssignment = async (targetExtensionID, method) => {
        setBusy(true);
        setError('');
        try {
            const response = await fetch(`/v1/users/${userID}/extensions/${targetExtensionID}`, { method, credentials: 'same-origin' });
            if (!response.ok)
                throw new Error(method === 'PUT' ? 'Could not assign this extension.' : 'Could not remove this extension.');
            await load();
            if (method === 'PUT')
                setExtensionID('');
        }
        catch (reason) {
            setError(reason instanceof Error ? reason.message : 'Could not update extension assignments.');
        }
        finally {
            setBusy(false);
        }
    };
    return _jsxs("section", { className: "py-8", children: [_jsx(Link, { to: "/users", className: "text-sm font-medium text-connected hover:underline", children: "\u2190 Users" }), loading ? _jsx("p", { className: "mt-8 text-sm text-muted-foreground", children: "Loading user details\u2026" }) : error && !user ? _jsx("p", { role: "alert", className: "mt-6 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault", children: error }) : user && _jsxs(_Fragment, { children: [_jsx("p", { className: "mt-6 text-sm font-medium text-connected", children: "Configuration / Users" }), _jsx("h1", { className: "mt-2 text-3xl font-semibold tracking-tight", children: user.name }), _jsxs("p", { className: "mt-2 text-sm text-muted-foreground", children: [user.email, " \u00B7 ", _jsx("span", { className: "capitalize", children: user.role })] }), error && _jsx("p", { role: "alert", className: "mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault", children: error }), _jsxs(Card, { className: "mt-7 shadow-none", children: [_jsxs(CardHeader, { children: [_jsx(CardTitle, { className: "text-base", children: "Assigned extensions" }), _jsx(CardDescription, { children: "Choose which internal extensions this user can use in the web phone." })] }), _jsxs(CardContent, { children: [_jsx("ul", { className: "divide-y divide-border", children: assigned.map(extension => _jsxs("li", { className: "flex items-center gap-3 py-3", children: [_jsx("span", { className: "font-mono text-sm", children: extension.number }), _jsx("span", { className: "text-sm text-muted-foreground", children: extension.name }), _jsx(Button, { size: "sm", variant: "outline", className: "ml-auto", disabled: busy, onClick: () => void updateAssignment(extension.id, 'DELETE'), children: "Remove" })] }, extension.id)) }), !assigned.length && _jsx("p", { className: "py-4 text-sm text-muted-foreground", children: "No internal extension is assigned to this user." }), _jsxs("div", { className: "mt-4 flex gap-2 border-t border-border pt-4", children: [_jsxs(Select, { value: extensionID, onValueChange: setExtensionID, disabled: busy, children: [_jsx(SelectTrigger, { "aria-label": "Extension to assign", className: "min-w-0 flex-1", children: _jsx(SelectValue, { placeholder: "Choose an extension" }) }), _jsx(SelectContent, { align: "start", children: extensions.filter(extension => !assigned.some(item => item.id === extension.id)).length === 0
                                                            ? _jsx(SelectItem, { value: "none", disabled: true, children: "No available extensions" })
                                                            : extensions.filter(extension => !assigned.some(item => item.id === extension.id)).map(extension => _jsxs(SelectItem, { value: extension.id, children: [extension.number, " \u00B7 ", extension.name] }, extension.id)) })] }), _jsx(Button, { disabled: !extensionID || extensionID === 'none' || busy, onClick: () => void updateAssignment(extensionID, 'PUT'), children: "Assign" })] })] })] })] })] });
}
function ExtensionDetailRoute() {
    const { extensionID = '' } = useParams();
    return _jsx(ExtensionDetailPage, { extensionID: extensionID });
}
function ExtensionDetailPage({ extensionID }) {
    const query = useQuery({
        queryKey: ['extensions'],
        queryFn: async () => {
            const response = await fetch('/v1/extensions', { credentials: 'same-origin' });
            if (!response.ok)
                throw new Error('You need an administrator account to view extension details.');
            return response.json();
        },
    });
    const extension = query.data?.find(item => item.id === extensionID);
    return _jsxs("section", { className: "py-8", children: [_jsx(Link, { to: "/extensions", className: "text-sm font-medium text-connected hover:underline", children: "\u2190 Extensions" }), query.isPending ? _jsx("p", { className: "mt-8 text-sm text-muted-foreground", children: "Loading extension details\u2026" })
                : query.error ? _jsx("p", { role: "alert", className: "mt-6 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault", children: query.error.message })
                    : !extension ? _jsx("p", { role: "status", className: "mt-6 rounded-lg border border-border p-4 text-sm text-muted-foreground", children: "This extension was not found or is disabled." })
                        : _jsxs(_Fragment, { children: [_jsxs("div", { className: "mt-6 flex flex-wrap items-end justify-between gap-4", children: [_jsxs("div", { children: [_jsx("p", { className: "text-sm font-medium text-connected", children: "Configuration / Extensions" }), _jsx("h1", { className: "mt-2 text-3xl font-semibold tracking-tight", children: extension.number }), _jsx("p", { className: "mt-2 text-sm text-muted-foreground", children: extension.name })] }), _jsx(Badge, { variant: "outline", className: extension.provisioningState === 'active' ? 'border-connected/30 text-connected' : extension.provisioningState === 'error' ? 'border-fault/30 text-fault' : 'text-muted-foreground', children: extension.provisioningState || 'active' })] }), _jsxs("div", { className: "mt-7 grid gap-5 lg:grid-cols-2", children: [_jsxs(Card, { className: "shadow-none", children: [_jsxs(CardHeader, { children: [_jsx(CardTitle, { className: "text-base", children: "Extension" }), _jsx(CardDescription, { children: "EchoPBX identity and provisioning state." })] }), _jsxs(CardContent, { className: "space-y-4 text-sm", children: [_jsx(DetailValue, { label: "Number", value: extension.number, mono: true }), _jsx(DetailValue, { label: "Display name", value: extension.name }), _jsx(DetailValue, { label: "Provisioning", value: extension.provisioningState || 'active' }), _jsx(DetailValue, { label: "Asterisk endpoint", value: `echopbx_${extension.number}`, mono: true }), _jsx(DetailValue, { label: "SIP authentication", value: "Generated and stored encrypted; password is never shown" })] })] }), _jsxs(Card, { className: "shadow-none", children: [_jsxs(CardHeader, { children: [_jsx(CardTitle, { className: "text-base", children: "Current phone settings" }), _jsx(CardDescription, { children: "Values EchoPBX currently projects to Asterisk for this endpoint." })] }), _jsxs(CardContent, { className: "space-y-4 text-sm", children: [_jsx(DetailValue, { label: "WebRTC", value: "Enabled" }), _jsx(DetailValue, { label: "Audio codecs", value: "Opus, G.711 \u03BC-law" }), _jsx(DetailValue, { label: "Direct media", value: "Disabled (media stays anchored through Asterisk)" }), _jsx(DetailValue, { label: "DTLS certificate", value: "Generated automatically by Asterisk" }), _jsx("p", { className: "border-t border-border pt-4 text-xs leading-5 text-muted-foreground", children: "Transport and dialplan context are supplied by Gateway configuration. Advanced PJSIP options are not editable here yet; EchoPBX intentionally does not expose every Asterisk database column as a user setting." })] })] })] })] })] });
}
function DetailValue({ label, value, mono = false }) {
    return _jsxs("div", { className: "grid gap-1 border-b border-border/70 pb-3 last:border-0 last:pb-0 sm:grid-cols-[145px_minmax(0,1fr)] sm:items-start", children: [_jsx("span", { className: "text-muted-foreground", children: label }), _jsx("span", { className: mono ? 'font-mono text-xs' : 'font-medium', children: value })] });
}
function ExtensionsPage() {
    const queryClient = useQueryClient();
    const [view, setView] = useState('internal');
    const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
    const [number, setNumber] = useState(''), [extensionName, setExtensionName] = useState('');
    const [editingTrunkID, setEditingTrunkID] = useState('');
    const [trunkName, setTrunkName] = useState(''), [provider, setProvider] = useState('twilio'), [sipDomain, setSipDomain] = useState(''), [outboundProxy, setOutboundProxy] = useState('');
    const [authType, setAuthType] = useState('ip_acl'), [authUsername, setAuthUsername] = useState(''), [password, setPassword] = useState('');
    const extensionsQuery = useQuery({ queryKey: ['extensions'], queryFn: async () => { const response = await fetch('/v1/extensions', { credentials: 'same-origin' }); if (!response.ok)
            throw new Error('Could not load extensions.'); return response.json(); } });
    const trunksQuery = useQuery({ queryKey: ['sipTrunks'], queryFn: async () => { const response = await fetch('/v1/sip-trunks', { credentials: 'same-origin' }); if (!response.ok)
            throw new Error('Could not load SIP trunks.'); return response.json(); } });
    const extensions = extensionsQuery.data ?? [];
    const trunks = trunksQuery.data ?? [];
    const createExtension = async (event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const response = await fetch('/v1/extensions', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ number, name: extensionName }) });
            if (!response.ok)
                throw new Error((await response.text()).trim() || 'Could not create extension.');
            const created = await response.json();
            setNumber('');
            setExtensionName('');
            setNotice(created.provisioningState === 'active' ? 'Internal extension created and provisioned.' : 'Internal extension created. Retry provisioning from the extension list when Asterisk Realtime is available.');
            await queryClient.invalidateQueries({ queryKey: ['extensions'] });
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Could not create extension.');
        }
        finally {
            setBusy(false);
        }
    };
    const provisionExtension = async (id) => {
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const response = await fetch(`/v1/extensions/${id}/provision`, { method: 'POST', credentials: 'same-origin' });
            if (!response.ok)
                throw new Error((await response.text()).trim() || 'Could not provision extension.');
            setNotice('Extension provisioned in Asterisk Realtime.');
            await queryClient.invalidateQueries({ queryKey: ['extensions'] });
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Could not provision extension.');
            await queryClient.invalidateQueries({ queryKey: ['extensions'] });
        }
        finally {
            setBusy(false);
        }
    };
    const resetTrunkForm = () => { setEditingTrunkID(''); setTrunkName(''); setProvider('twilio'); setSipDomain(''); setOutboundProxy(''); setAuthType('ip_acl'); setAuthUsername(''); setPassword(''); };
    const editTrunk = (trunk) => { setView('trunks'); setEditingTrunkID(trunk.id); setTrunkName(trunk.name); setProvider(trunk.provider); setSipDomain(trunk.sipDomain); setOutboundProxy(trunk.outboundProxy); setAuthType(trunk.authType); setAuthUsername(trunk.authUsername || ''); setPassword(''); setNotice('Enter a new password only if you want to rotate the stored SIP credential.'); };
    const saveTrunk = async (event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const payload = { name: trunkName, provider, sipDomain, outboundProxy, authType, authUsername: authType === 'credentials' ? authUsername : '', password: authType === 'credentials' ? password : '' };
            const response = await fetch(editingTrunkID ? `/v1/sip-trunks/${editingTrunkID}` : '/v1/sip-trunks', { method: editingTrunkID ? 'PUT' : 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
            if (!response.ok)
                throw new Error((await response.text()).trim() || 'Could not save SIP trunk.');
            resetTrunkForm();
            setNotice('SIP trunk saved. It remains pending until Asterisk Realtime projection is configured.');
            await queryClient.invalidateQueries({ queryKey: ['sipTrunks'] });
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Could not save SIP trunk.');
        }
        finally {
            setBusy(false);
        }
    };
    const deleteTrunk = async (id) => {
        if (!window.confirm('Delete this SIP trunk configuration?'))
            return;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const response = await fetch(`/v1/sip-trunks/${id}`, { method: 'DELETE', credentials: 'same-origin' });
            if (!response.ok)
                throw new Error('Could not delete SIP trunk.');
            if (editingTrunkID === id)
                resetTrunkForm();
            await queryClient.invalidateQueries({ queryKey: ['sipTrunks'] });
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Could not delete SIP trunk.');
        }
        finally {
            setBusy(false);
        }
    };
    return _jsxs("section", { className: "py-8", children: [_jsx("p", { className: "text-sm font-medium text-connected", children: "Configuration" }), _jsx("h1", { className: "mt-2 text-3xl font-semibold tracking-tight", children: "Extensions" }), _jsx("p", { className: "mt-2 max-w-2xl text-sm text-muted-foreground", children: "Manage internal phone extensions and external SIP connections. SIP trunks connect EchoPBX to a carrier or SIP domain and are not assigned to users." }), (error || extensionsQuery.error || trunksQuery.error) && _jsx("p", { role: "alert", className: "mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault", children: error || extensionsQuery.error?.message || trunksQuery.error?.message }), notice && _jsx("p", { role: "status", className: "mt-5 rounded-lg border border-connected/30 bg-connected/5 p-3 text-sm text-connected", children: notice }), _jsxs(Tabs, { value: view, onValueChange: value => { setView(value); setError(''); setNotice(''); }, children: [_jsxs(TabsList, { "aria-label": "Extension configuration", children: [_jsx(TabsTrigger, { value: "internal", children: "Internal extensions" }), _jsx(TabsTrigger, { value: "trunks", children: "SIP trunks" })] }), _jsxs(TabsContent, { value: "internal", className: "grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]", children: [_jsxs(Card, { className: "shadow-none", children: [_jsxs(CardHeader, { children: [_jsx(CardTitle, { className: "text-base", children: "Internal extensions" }), _jsx(CardDescription, { children: "Internal endpoints can be assigned to users after they are provisioned in Asterisk Realtime." })] }), _jsxs(CardContent, { children: [_jsx("div", { className: "overflow-x-auto", children: _jsxs("table", { className: "w-full min-w-[640px] text-left text-sm", children: [_jsx("thead", { children: _jsxs("tr", { className: "border-b text-xs text-muted-foreground", children: [_jsx("th", { className: "pb-3 font-medium", children: "Number" }), _jsx("th", { className: "pb-3 font-medium", children: "Name" }), _jsx("th", { className: "pb-3 font-medium", children: "Provisioning" }), _jsx("th", { className: "pb-3 text-right font-medium", children: "Actions" })] }) }), _jsx("tbody", { className: "divide-y divide-border", children: extensions.map(extension => _jsxs("tr", { children: [_jsx("td", { className: "py-3 font-mono", children: extension.number }), _jsx("td", { className: "py-3", children: extension.name }), _jsx("td", { className: "py-3", children: _jsx(Badge, { variant: "outline", className: extension.provisioningState === 'active' ? 'border-connected/30 text-connected' : extension.provisioningState === 'error' ? 'border-fault/30 text-fault' : 'text-muted-foreground', children: extension.provisioningState || 'active' }) }), _jsx("td", { className: "py-2 text-right", children: _jsxs("div", { className: "inline-flex items-center gap-2", children: [extension.provisioningState !== 'active' && _jsx(Button, { size: "sm", variant: "outline", disabled: busy, onClick: () => void provisionExtension(extension.id), children: "Retry provisioning" }), _jsx(Link, { className: "text-sm font-medium text-connected hover:underline", to: `/extensions/${extension.id}`, children: "Details" })] }) })] }, extension.id)) })] }) }), extensionsQuery.isPending && _jsx("p", { className: "py-6 text-sm text-muted-foreground", children: "Loading extensions\u2026" }), !extensions.length && !extensionsQuery.isPending && _jsx("p", { className: "py-6 text-sm text-muted-foreground", children: "No internal extensions yet." })] })] }), _jsxs(Card, { className: "shadow-none", children: [_jsxs(CardHeader, { children: [_jsx(CardTitle, { className: "text-base", children: "Create an internal extension" }), _jsx(CardDescription, { children: "Choose a unique number and a clear display name." })] }), _jsx(CardContent, { children: _jsxs("form", { className: "space-y-4", onSubmit: event => void createExtension(event), children: [_jsxs("div", { children: [_jsx("label", { htmlFor: "new-extension-number", className: "mb-2 block text-sm font-medium", children: "Extension number" }), _jsx(Input, { id: "new-extension-number", value: number, onChange: event => setNumber(event.target.value.replace(/\D/g, '').slice(0, 12)), inputMode: "numeric", placeholder: "1001", required: true, minLength: 2 })] }), _jsxs("div", { children: [_jsx("label", { htmlFor: "new-extension-name", className: "mb-2 block text-sm font-medium", children: "Display name" }), _jsx(Input, { id: "new-extension-name", value: extensionName, onChange: event => setExtensionName(event.target.value), placeholder: "Front desk", required: true, maxLength: 100 })] }), _jsx(Button, { className: "w-full", disabled: busy || number.length < 2 || !extensionName.trim(), children: busy ? 'Creating…' : 'Create extension' }), _jsx("p", { className: "text-xs leading-5 text-muted-foreground", children: "SIP credentials are generated automatically. Extensions stay unavailable to the web phone until Asterisk Realtime provisioning succeeds." })] }) })] })] }), _jsxs(TabsContent, { value: "trunks", className: "grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_420px]", children: [_jsxs(Card, { className: "shadow-none", children: [_jsxs(CardHeader, { children: [_jsx(CardTitle, { className: "text-base", children: "Carrier SIP domains" }), _jsx(CardDescription, { children: "Configure Twilio SIP Domains or another SIP provider. Credentials are encrypted and never returned to the browser." })] }), _jsxs(CardContent, { children: [_jsx("div", { className: "overflow-x-auto", children: _jsxs("table", { className: "w-full min-w-[640px] text-left text-sm", children: [_jsx("thead", { children: _jsxs("tr", { className: "border-b text-xs text-muted-foreground", children: [_jsx("th", { className: "pb-3 font-medium", children: "Name" }), _jsx("th", { className: "pb-3 font-medium", children: "SIP domain" }), _jsx("th", { className: "pb-3 font-medium", children: "Auth" }), _jsx("th", { className: "pb-3 font-medium", children: "State" }), _jsx("th", { className: "pb-3 text-right font-medium", children: "Actions" })] }) }), _jsx("tbody", { className: "divide-y divide-border", children: trunks.map(trunk => _jsxs("tr", { children: [_jsxs("td", { className: "py-3", children: [_jsx("span", { className: "font-medium", children: trunk.name }), _jsx("span", { className: "ml-2 text-xs uppercase text-muted-foreground", children: trunk.provider })] }), _jsx("td", { className: "py-3 font-mono text-xs", children: trunk.sipDomain }), _jsx("td", { className: "py-3 text-muted-foreground", children: trunk.authType === 'ip_acl' ? 'IP allowlist' : trunk.hasCredentials ? 'Credentials set' : 'Credentials missing' }), _jsx("td", { className: "py-3", children: _jsx(Badge, { variant: "outline", children: trunk.provisioningState }) }), _jsxs("td", { className: "py-3 text-right", children: [_jsx(Button, { size: "sm", variant: "ghost", disabled: busy, onClick: () => editTrunk(trunk), children: "Edit" }), _jsx(Button, { size: "sm", variant: "ghost", className: "text-fault", disabled: busy, onClick: () => void deleteTrunk(trunk.id), children: "Delete" })] })] }, trunk.id)) })] }) }), trunksQuery.isPending && _jsx("p", { className: "py-6 text-sm text-muted-foreground", children: "Loading SIP trunks\u2026" }), !trunks.length && !trunksQuery.isPending && _jsx("p", { className: "py-6 text-sm text-muted-foreground", children: "No SIP trunk configured yet." })] })] }), _jsxs(Card, { className: "shadow-none", children: [_jsxs(CardHeader, { children: [_jsx(CardTitle, { className: "text-base", children: editingTrunkID ? 'Edit SIP trunk' : 'Add a SIP trunk' }), _jsx(CardDescription, { children: "Use the domain provided by your carrier, such as a Twilio SIP Domain." })] }), _jsx(CardContent, { children: _jsxs("form", { className: "space-y-4", onSubmit: event => void saveTrunk(event), children: [_jsxs("div", { children: [_jsx("label", { htmlFor: "trunk-name", className: "mb-2 block text-sm font-medium", children: "Connection name" }), _jsx(Input, { id: "trunk-name", value: trunkName, onChange: event => setTrunkName(event.target.value), placeholder: "Twilio Support", required: true, maxLength: 100 })] }), _jsxs("div", { children: [_jsx("label", { htmlFor: "trunk-provider", className: "mb-2 block text-sm font-medium", children: "Provider" }), _jsxs(Select, { value: provider, onValueChange: value => setProvider(value), children: [_jsx(SelectTrigger, { id: "trunk-provider", className: "w-full", children: _jsx(SelectValue, {}) }), _jsxs(SelectContent, { children: [_jsx(SelectItem, { value: "twilio", children: "Twilio SIP Domain" }), _jsx(SelectItem, { value: "generic", children: "Other SIP provider" })] })] })] }), _jsxs("div", { children: [_jsx("label", { htmlFor: "trunk-domain", className: "mb-2 block text-sm font-medium", children: "SIP domain" }), _jsx(Input, { id: "trunk-domain", value: sipDomain, onChange: event => setSipDomain(event.target.value), placeholder: "example.sip.twilio.com", required: true, autoComplete: "off" }), _jsx("p", { className: "mt-1 text-xs text-muted-foreground", children: "Enter a hostname only, without sip:, port, or path." })] }), _jsxs("div", { children: [_jsxs("label", { htmlFor: "trunk-proxy", className: "mb-2 block text-sm font-medium", children: ["Outbound proxy ", _jsx("span", { className: "font-normal text-muted-foreground", children: "(optional)" })] }), _jsx(Input, { id: "trunk-proxy", value: outboundProxy, onChange: event => setOutboundProxy(event.target.value), placeholder: "proxy.example.com", autoComplete: "off" })] }), _jsxs("div", { children: [_jsx("label", { htmlFor: "trunk-auth", className: "mb-2 block text-sm font-medium", children: "Authentication" }), _jsxs(Select, { value: authType, onValueChange: value => setAuthType(value), children: [_jsx(SelectTrigger, { id: "trunk-auth", className: "w-full", children: _jsx(SelectValue, {}) }), _jsxs(SelectContent, { children: [_jsx(SelectItem, { value: "ip_acl", children: "IP allowlist" }), _jsx(SelectItem, { value: "credentials", children: "Username and password" })] })] })] }), authType === 'credentials' && _jsxs(_Fragment, { children: [_jsxs("div", { children: [_jsx("label", { htmlFor: "trunk-username", className: "mb-2 block text-sm font-medium", children: "Authentication username" }), _jsx(Input, { id: "trunk-username", value: authUsername, onChange: event => setAuthUsername(event.target.value), required: true, autoComplete: "off" })] }), _jsxs("div", { children: [_jsx("label", { htmlFor: "trunk-password", className: "mb-2 block text-sm font-medium", children: editingTrunkID ? 'New password (optional)' : 'Password' }), _jsx(Input, { id: "trunk-password", type: "password", value: password, onChange: event => setPassword(event.target.value), required: !editingTrunkID, autoComplete: "new-password", minLength: 12, placeholder: editingTrunkID ? 'Leave blank to keep current password' : '12 or more characters' })] })] }), _jsxs("div", { className: "flex gap-2", children: [_jsx(Button, { className: "flex-1", disabled: busy || !trunkName.trim() || !sipDomain.trim() || authType === 'credentials' && (!authUsername.trim() || !editingTrunkID && password.length < 12), children: busy ? 'Saving…' : editingTrunkID ? 'Save trunk' : 'Create trunk' }), editingTrunkID && _jsx(Button, { type: "button", variant: "outline", disabled: busy, onClick: resetTrunkForm, children: "Cancel" })] }), _jsx("p", { className: "text-xs leading-5 text-muted-foreground", children: "A new trunk stays pending until its Asterisk Realtime projection and routing rules are configured." })] }) })] })] })] })] });
}
function ActiveCallBanner({ call, state, muted, message, onAnswer, onHangup, onToggleMute }) {
    const [seconds, setSeconds] = useState(() => call.startedAt ? Math.floor((Date.now() - call.startedAt) / 1000) : 0);
    useEffect(() => {
        if (!call.startedAt)
            return;
        const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - call.startedAt) / 1000)), 1000);
        return () => window.clearInterval(timer);
    }, [call.startedAt]);
    const duration = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    const label = state === 'ringing' ? 'Incoming call' : state === 'in_call' ? 'In call' : state === 'ending' ? 'Ending call' : state === 'reconnecting' ? 'Reconnecting' : state === 'error' ? 'Connection problem' : 'Calling';
    return (_jsxs("section", { "aria-live": "polite", className: "mb-5 flex flex-wrap items-center gap-3 rounded-xl bg-control-room px-4 py-3 text-white", children: [_jsx("span", { className: `size-2 rounded-full ${state === 'ringing' ? 'motion-safe:animate-pulse bg-signal-amber' : 'bg-connected'}` }), _jsx("span", { className: "font-medium", children: label }), _jsxs("span", { className: "font-mono text-sm text-slate-300", children: [call.from, " \u2192 ", call.to] }), message && _jsx("span", { role: "alert", className: "basis-full text-xs text-red-100 sm:basis-auto", children: message }), call.startedAt !== null && (_jsxs("span", { className: "ml-auto flex items-center gap-1.5 font-mono text-sm", children: [_jsx(Clock3, { className: "size-4" }), duration] })), _jsxs("div", { className: `ml-auto flex items-center gap-2 ${call.startedAt !== null ? 'ml-0' : ''}`, children: [state === 'ringing' ? (_jsxs(Button, { size: "sm", className: "gap-2 bg-connected text-white hover:bg-connected/90", onClick: onAnswer, children: [_jsx(PhoneCall, { className: "size-4" }), "Answer"] })) : state === 'in_call' ? (_jsxs(Button, { variant: "ghost", size: "sm", className: "gap-2 text-white hover:bg-white/10 hover:text-white", onClick: onToggleMute, children: [muted ? _jsx(MicOff, { className: "size-4" }) : _jsx(Mic, { className: "size-4" }), muted ? 'Unmute' : 'Mute'] })) : null, _jsxs(Button, { variant: "destructive", size: "sm", className: "gap-2", onClick: onHangup, disabled: state === 'ending', children: [_jsx(PhoneOff, { className: "size-4" }), state === 'ringing' ? 'Decline' : 'End call'] })] })] }));
}
function Stat({ label, value, mono = false }) {
    return _jsxs("div", { className: "min-w-20", children: [_jsx("p", { className: "text-xs text-slate-400", children: label }), _jsx("p", { className: `mt-2 text-lg font-semibold text-white ${mono ? 'font-mono text-sm' : ''}`, children: value })] });
}
function ConnectionCard({ title, description, state, method, detail, icon }) {
    const healthy = state === 'connected';
    const unavailable = state === 'unavailable' || state === 'disconnected';
    return (_jsx(Card, { className: "border-border/80 shadow-none", children: _jsxs(CardContent, { className: "flex items-center gap-3 p-4", children: [_jsx("div", { className: "grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground", children: icon }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "truncate text-sm font-medium", children: title }), _jsx("p", { className: "mt-1 truncate text-xs text-muted-foreground", children: method }), detail && _jsx("p", { className: "mt-1 line-clamp-2 text-xs text-fault", title: detail, children: detail })] }), _jsxs(Badge, { variant: "outline", className: healthy ? 'border-connected/30 bg-connected/5 text-connected' : unavailable ? 'border-fault/30 bg-fault/5 text-fault' : 'text-muted-foreground', children: [_jsx("span", { className: `mr-1.5 size-1.5 rounded-full ${healthy ? 'bg-connected' : unavailable ? 'bg-fault' : 'bg-signal-amber'}` }), healthy ? 'Connected' : state === 'unknown' ? 'Checking' : state.replace('_', ' ')] }), _jsx("span", { className: "sr-only", children: description })] }) }));
}
function PhoneDock({ number, setNumber, appendDigit, phoneState, phoneMessage, extension, registeredExtensions, onSelectExtension, onCall }) {
    const [dialError, setDialError] = useState('');
    const busy = ['connecting', 'reconnecting', 'registering', 'calling', 'ringing', 'ending'].includes(phoneState);
    const statusLabel = phoneState === 'registered' ? 'Ready' : phoneState === 'in_call' ? 'In call' : phoneState === 'offline' ? 'Offline' : phoneState === 'error' ? 'Unavailable' : phoneState[0].toUpperCase() + phoneState.slice(1);
    return (_jsxs(Card, { className: "phone-dock sticky top-6 overflow-hidden border-0 bg-panel-slate text-white shadow-lg shadow-slate-900/10", children: [_jsxs(CardHeader, { className: "pb-4", children: [_jsxs("div", { className: "flex items-start justify-between gap-3", children: [_jsxs("div", { children: [_jsx(CardTitle, { className: "text-base text-white", children: "Web phone" }), _jsx(CardDescription, { className: "mt-1 text-slate-300", children: registeredExtensions.length > 1 ? 'Choose a registered line.' : `${extension.number} · ${extension.name}` })] }), _jsx(Badge, { className: "border border-white/10 bg-white/10 text-slate-200", children: statusLabel })] }), (phoneMessage || dialError) && _jsx("p", { role: "alert", className: "rounded-lg border border-red-300/20 bg-red-500/10 p-2.5 text-xs leading-5 text-red-100", children: dialError || phoneMessage })] }), _jsxs(CardContent, { className: "space-y-4", children: [registeredExtensions.length > 1 && _jsxs("div", { children: [_jsx("label", { htmlFor: "registered-line", className: "mb-2 block text-xs font-medium text-slate-300", children: "Registered line" }), _jsxs(Select, { value: extension.id, onValueChange: onSelectExtension, children: [_jsx(SelectTrigger, { id: "registered-line", className: "h-10 w-full rounded-xl border-white/15 bg-white/5 text-slate-200 focus-visible:border-signal-amber focus-visible:ring-signal-amber", children: _jsx(SelectValue, {}) }), _jsx(SelectContent, { align: "start", className: "border-white/10 bg-panel-slate text-white", children: registeredExtensions.map(item => _jsxs(SelectItem, { value: item.id, className: "focus:bg-white/10 focus:text-white", children: [item.number, " \u00B7 ", item.name] }, item.id)) })] })] }), _jsxs("div", { className: "relative", children: [_jsx("label", { htmlFor: "dial-number", className: "sr-only", children: "Phone number to call" }), _jsx(Input, { id: "dial-number", inputMode: "tel", autoComplete: "tel", placeholder: "Enter a number", value: number, onChange: (event) => setNumber(event.target.value.replace(/[^\d+*#() -]/g, '').slice(0, 32)), className: "h-12 border-white/15 bg-white/5 pr-11 font-mono text-lg text-white placeholder:text-slate-400 focus-visible:ring-signal-amber" }), _jsx(Button, { type: "button", variant: "ghost", size: "icon", "aria-label": "Delete last digit", disabled: !number, onClick: () => setNumber(number.slice(0, -1)), className: "absolute right-1 top-1 size-10 text-slate-300 hover:bg-white/10 hover:text-white", children: _jsx(Delete, {}) })] }), _jsx("div", { className: "grid grid-cols-3 gap-2", "aria-label": "Dial keypad", children: keys.map(([digit, letters]) => (_jsxs(Button, { type: "button", variant: "ghost", onClick: () => appendDigit(digit), className: "h-[54px] flex-col gap-0 rounded-xl bg-white/[0.06] text-white hover:bg-white/[0.12]", children: [_jsx("span", { className: "font-mono text-lg leading-5", children: digit }), _jsx("span", { className: "min-h-3 text-[8px] tracking-[0.16em] text-slate-400", children: letters })] }, digit))) }), _jsxs(Button, { type: "button", disabled: !number.trim() || busy || phoneState === 'in_call', onClick: () => { setDialError(''); void onCall(extension, number).catch((error) => setDialError(error instanceof Error ? error.message : 'Could not start call')); }, className: "h-11 w-full gap-2 bg-signal-amber text-control-room hover:bg-signal-amber/90 disabled:bg-white/10 disabled:text-slate-400", children: [_jsx(PhoneCall, { className: "size-4" }), " Call"] }), _jsx("p", { className: "text-center text-xs leading-5 text-slate-300", children: "Extension registered. You can now place a call." })] })] }));
}
function VoiceDialog({ open, onOpenChange, extensions, registeredExtensionIDs, phoneStates, phoneMessages, loading, error, onRegister, onUnregister, onOpenPhone }) {
    const [busyIDs, setBusyIDs] = useState([]);
    const [actionError, setActionError] = useState('');
    const run = async (extension, action) => {
        setBusyIDs(current => [...current, extension.id]);
        setActionError('');
        try {
            await action();
        }
        catch (failure) {
            setActionError(failure instanceof Error ? failure.message : 'Voice action failed.');
        }
        finally {
            setBusyIDs(current => current.filter(id => id !== extension.id));
        }
    };
    return _jsx(Sheet, { open: open, onOpenChange: onOpenChange, children: _jsxs(SheetContent, { side: "top", className: "!inset-x-auto !left-1/2 !right-auto !top-1/2 !bottom-auto !h-auto !max-h-[85vh] !w-[calc(100%-2rem)] !max-w-lg !-translate-x-1/2 !-translate-y-1/2 overflow-y-auto rounded-2xl border border-border bg-background p-0 shadow-2xl", children: [_jsxs(SheetHeader, { className: "border-b border-border pr-14", children: [_jsx(SheetTitle, { children: "Voice" }), _jsx(SheetDescription, { children: "Manage browser registrations for your assigned lines. Register multiple extensions independently; open the phone when a line is ready." })] }), _jsxs("div", { className: "space-y-5 p-6", children: [(error || actionError) && _jsx("p", { role: "alert", className: "rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault", children: actionError || error }), _jsxs("section", { "aria-labelledby": "voice-lines-title", children: [_jsxs("div", { className: "mb-3 flex items-center justify-between", children: [_jsx("h3", { id: "voice-lines-title", className: "text-sm font-semibold", children: "Extensions" }), _jsxs("span", { className: "text-xs text-muted-foreground", children: [registeredExtensionIDs.length, " registered"] })] }), loading ? _jsx("p", { className: "text-sm text-muted-foreground", children: "Loading assigned extensions\u2026" }) : extensions.length ? _jsx("ul", { className: "divide-y divide-border rounded-xl border border-border", children: extensions.map(extension => {
                                        const state = phoneStates[extension.id] ?? 'offline';
                                        const isRegistered = registeredExtensionIDs.includes(extension.id) && !['offline', 'error'].includes(state);
                                        const busy = busyIDs.includes(extension.id) || ['connecting', 'registering', 'reconnecting'].includes(state);
                                        return _jsxs("li", { className: "flex flex-wrap items-center gap-3 p-3", children: [_jsx("span", { className: `size-2 shrink-0 rounded-full ${isRegistered ? 'bg-connected' : state === 'error' ? 'bg-fault' : 'bg-muted-foreground/35'}` }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsxs("span", { className: "block truncate text-sm font-medium", children: [extension.number, " \u00B7 ", extension.name] }), _jsx("span", { className: "text-xs capitalize text-muted-foreground", children: isRegistered ? 'Ready' : state === 'offline' ? 'Not registered' : state }), phoneMessages[extension.id] && state === 'error' && _jsx("span", { className: "mt-1 block text-xs text-fault", children: phoneMessages[extension.id] })] }), isRegistered
                                                    ? _jsx(Button, { size: "sm", variant: "outline", disabled: busy, onClick: () => void run(extension, () => onUnregister(extension)), children: "Unregister" })
                                                    : _jsx(Button, { size: "sm", disabled: busy, onClick: () => void run(extension, () => onRegister(extension)), children: busy ? 'Registering…' : 'Register' })] }, extension.id);
                                    }) }) : _jsx("p", { className: "rounded-xl border border-dashed border-border p-4 text-sm leading-6 text-muted-foreground", children: "No provisioned extensions are assigned to your account yet. Ask an administrator to assign one." })] }), _jsxs("section", { "aria-labelledby": "voice-queues-title", className: "rounded-xl border border-dashed border-border p-4", children: [_jsx("h3", { id: "voice-queues-title", className: "text-sm font-semibold", children: "Queues" }), _jsx("p", { className: "mt-1 text-sm text-muted-foreground", children: "Queue sign-in will be available here when queue management is added." })] }), _jsxs("div", { className: "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", children: [_jsx(Button, { type: "button", variant: "outline", onClick: () => onOpenChange(false), children: "Close" }), registeredExtensionIDs.length > 0 && _jsxs(Button, { type: "button", onClick: onOpenPhone, children: [_jsx(Phone, { className: "mr-2 size-4" }), "Open phone"] })] })] })] }) });
}
export default App;
