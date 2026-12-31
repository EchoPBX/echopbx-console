import { useState } from 'react'
import { BellIcon } from 'lucide-react'
import { PhoneDock } from '@/components/phone/phone-dock'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { lineStatus } from '@/lib/desk'
import type { LineState } from '@/lib/softphone'
import type { ExtensionItem } from '@/types'

type PanelProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  extensions: ExtensionItem[]
  registeredExtensionIDs: string[]
  selectedExtensionID: string
  onSelectExtension: (id: string) => void
  phoneStates: Record<string, LineState>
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
    <SheetContent data-phone-panel onOpenAutoFocus={event => { if (dock.call) event.preventDefault() }} className="w-full gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-[390px]" onInteractOutside={event => event.preventDefault()}>
      <SheetHeader className="pr-16">
        <SheetTitle>Phone</SheetTitle>
        <SheetDescription>Connect a line to make and receive calls in this browser.</SheetDescription>
      </SheetHeader>
      <div className="space-y-4 px-4 pb-6">
        {(error || actionError) && <p role="alert" className="rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{actionError || error}</p>}
        <PhoneDock {...dock} />
        <section aria-labelledby="phone-lines-title">
          <h3 id="phone-lines-title" className="mb-2 text-sm font-semibold">Lines</h3>
          {loading ? <Skeleton className="h-14 w-full" /> : extensions.length ? <ul className="divide-y divide-border rounded-lg border border-border">
            {extensions.map(extension => {
              const state = phoneStates[extension.id] ?? 'offline'
              const wanted = registeredExtensionIDs.includes(extension.id)
              const registered = wanted && state === 'registered'
              const busy = busyIDs.includes(extension.id) || ['connecting', 'registering', 'reconnecting'].includes(state)
              const inUse = registered && extensions.length > 1 && selectedExtensionID === extension.id
              return <li key={extension.id} className="flex flex-wrap items-center gap-2 p-3">
                <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${registered ? 'bg-connected' : state === 'error' ? 'bg-fault' : 'bg-muted-foreground/35'}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{extension.number} · {extension.name}</span>
                  <span className="text-xs text-muted-foreground">{inUse ? 'Ready, used for new calls' : lineStatus(state)}</span>
                  {phoneMessages[extension.id] && state === 'error' && <span className="mt-1 block text-xs text-fault">{phoneMessages[extension.id]}</span>}
                </span>
                {registered && extensions.length > 1 && !inUse && <Button size="sm" variant="ghost" onClick={() => onSelectExtension(extension.id)}>Use</Button>}
                {registered
                  ? <Button size="sm" variant="outline" disabled={dock.call !== null} aria-describedby={dock.call ? `line-busy-${extension.id}` : undefined} onClick={() => void run(extension, () => onUnregister(extension))}>Disconnect</Button>
                  : <Button size="sm" disabled={busy} onClick={() => void run(extension, () => onRegister(extension))}>{busy ? 'Connecting…' : state === 'error' ? 'Reconnect' : 'Connect'}</Button>}
                {registered && dock.call && <span id={`line-busy-${extension.id}`} className="basis-full text-xs text-muted-foreground">End the call to disconnect.</span>}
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
