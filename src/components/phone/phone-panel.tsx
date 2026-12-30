import { useState } from 'react'
import { BellIcon } from 'lucide-react'
import { PhoneDock } from '@/components/phone/phone-dock'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import type { PhoneState } from '@/lib/softphone'
import type { ExtensionItem } from '@/types'

type PanelProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  extensions: ExtensionItem[]
  registeredExtensionIDs: string[]
  selectedExtensionID: string
  onSelectExtension: (id: string) => void
  phoneStates: Record<string, PhoneState>
  phoneMessages: Record<string, string>
  loading: boolean
  error: string
  onRegister: (extension: ExtensionItem) => Promise<void>
  onUnregister: (extension: ExtensionItem) => Promise<void>
  dock: React.ComponentProps<typeof PhoneDock>
}

/** Lines and phone in one docked panel. It is not modal: the page behind stays usable. */
export function PhonePanel({ open, onOpenChange, extensions, registeredExtensionIDs, selectedExtensionID, onSelectExtension, phoneStates, phoneMessages, loading, error, onRegister, onUnregister, dock }: PanelProps) {
  const [busyIDs, setBusyIDs] = useState<string[]>([])
  const [actionError, setActionError] = useState('')
  const [permission, setPermission] = useState(() => typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)
  const run = async (extension: ExtensionItem, action: () => Promise<void>) => {
    setBusyIDs(current => [...current, extension.id])
    setActionError('')
    try { await action() }
    catch (failure) { setActionError(failure instanceof Error ? failure.message : 'Could not change the line.') }
    finally { setBusyIDs(current => current.filter(id => id !== extension.id)) }
  }
  return <Sheet open={open} onOpenChange={onOpenChange} modal={false}>
    <SheetContent className="w-full gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-[390px]" onInteractOutside={event => event.preventDefault()}>
      <SheetHeader className="pr-16">
        <SheetTitle>Phone</SheetTitle>
        <SheetDescription>Register a line to place and receive calls in this browser.</SheetDescription>
      </SheetHeader>
      <div className="space-y-4 px-4 pb-6">
        {(error || actionError) && <p role="alert" className="rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{actionError || error}</p>}
        <PhoneDock {...dock} />
        <section aria-labelledby="phone-lines-title">
          <h3 id="phone-lines-title" className="mb-2 text-sm font-semibold">Lines</h3>
          {loading ? <Skeleton className="h-14 w-full" /> : extensions.length ? <ul className="divide-y divide-border rounded-lg border border-border">
            {extensions.map(extension => {
              const state = phoneStates[extension.id] ?? 'offline'
              const registered = registeredExtensionIDs.includes(extension.id) && !['offline', 'error'].includes(state)
              const busy = busyIDs.includes(extension.id) || ['connecting', 'registering', 'reconnecting'].includes(state)
              const inUse = registered && registeredExtensionIDs.length > 1 && selectedExtensionID === extension.id
              return <li key={extension.id} className="flex flex-wrap items-center gap-2 p-3">
                <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${registered ? 'bg-connected' : state === 'error' ? 'bg-fault' : 'bg-muted-foreground/35'}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{extension.number} · {extension.name}</span>
                  <span className="text-xs text-muted-foreground">{registered ? (inUse ? 'Ready, used for new calls' : 'Ready') : state === 'offline' ? 'Not registered' : state === 'error' ? 'Unavailable' : 'Connecting'}</span>
                  {phoneMessages[extension.id] && state === 'error' && <span className="mt-1 block text-xs text-fault">{phoneMessages[extension.id]}</span>}
                </span>
                {registered && registeredExtensionIDs.length > 1 && !inUse && <Button size="sm" variant="ghost" onClick={() => onSelectExtension(extension.id)}>Use</Button>}
                {registered
                  ? <Button size="sm" variant="outline" disabled={busy || dock.call !== null} onClick={() => void run(extension, () => onUnregister(extension))}>Unregister</Button>
                  : <Button size="sm" disabled={busy} onClick={() => void run(extension, () => onRegister(extension))}>{busy ? 'Registering…' : 'Register'}</Button>}
              </li>
            })}
          </ul> : <p className="rounded-lg border border-dashed border-border p-4 text-sm leading-6 text-muted-foreground">No extension is ready for your account. Ask an administrator to assign one.</p>}
        </section>
        {permission === 'default' && <Button type="button" variant="outline" className="w-full" onClick={() => void Notification.requestPermission().then(setPermission)}>
          <BellIcon />Notify me about incoming calls
        </Button>}
        {permission === 'denied' && <p className="text-xs text-muted-foreground">Notifications are blocked. Allow them in the browser to be told about calls while you are in another tab.</p>}
      </div>
    </SheetContent>
  </Sheet>
}
