import { useState } from 'react'
import { Phone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import type { PhoneState } from '@/lib/softphone'
import type { ExtensionItem } from '@/types'

export function VoiceDialog({ open, onOpenChange, extensions, registeredExtensionIDs, phoneStates, phoneMessages, loading, error, onRegister, onUnregister, onOpenPhone }: {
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
