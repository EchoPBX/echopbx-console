import { useState, type RefObject } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { SipAccount } from '@/types'

/**
 * Shows a new SIP password once. The account is held by the caller only while the
 * dialog is open; closing the dialog drops it. Never pass it to the query cache or storage.
 */
export function SipPasswordDialog({ account, onClose, returnFocus, line }: { account: SipAccount | null; onClose: () => void; returnFocus?: RefObject<HTMLButtonElement | null>; line?: string }) {
  // `line` names a GXW4108 line; without it the password is for an external phone.
  return <Dialog open={account !== null} onOpenChange={open => { if (!open) onClose() }}>
    {/* The button that opened it was disabled meanwhile, so focus is sent back by hand. */}
    <DialogContent aria-describedby="sip-password-description" className="max-h-[calc(100svh-2rem)] overflow-y-auto" onCloseAutoFocus={event => { if (returnFocus?.current) { event.preventDefault(); returnFocus.current.focus() } }}>
      {account && <SipPasswordFields account={account} line={line} />}
    </DialogContent>
  </Dialog>
}

function SipPasswordFields({ account, line }: { account: SipAccount; line?: string }) {
  const [copied, setCopied] = useState('')
  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(label)
      toast.success(`${label} copied.`)
    } catch {
      toast.error(`Could not copy the ${label.toLowerCase()}. Select it and copy it by hand.`)
    }
  }
  const rows: { label: string; value: string; secret?: boolean }[] = [
    { label: 'Server', value: account.server },
    { label: 'Username', value: account.username },
    { label: 'Password', value: account.password, secret: true },
    { label: 'Transport', value: account.transport.toUpperCase() },
  ]
  return <>
    <DialogHeader>
      <DialogTitle>{line ? `New password for ${line}` : 'New SIP password'}</DialogTitle>
      <DialogDescription id="sip-password-description">{line
        ? 'On the GXW4108, set the server in Profile 1. Under Channels, on the port for this line, use the username as SIP User ID and Authentication ID, and the password as Authen Password. The password is shown only now, and the previous one no longer works.'
        : 'Enter these settings in your external SIP phone. The password is shown only now. The previous password for this extension stops working as soon as this one is created.'}</DialogDescription>
    </DialogHeader>
    <dl className="grid gap-3 text-sm">
      {rows.map(row => <div key={row.label} className="grid items-center gap-2 border-b border-border/70 pb-3 last:border-0 sm:grid-cols-[120px_minmax(0,1fr)_auto]">
        <dt className="text-muted-foreground">{row.label}</dt>
        <dd className={`min-w-0 break-all ${row.label === 'Server' || row.label === 'Username' || row.secret ? 'font-mono text-xs' : 'font-medium'}`}>{row.value}</dd>
        <Button type="button" size="sm" variant="outline" onClick={() => void copy(row.label, row.value)}>{copied === row.label ? 'Copied' : `Copy ${row.label.toLowerCase()}`}</Button>
      </div>)}
    </dl>
    <p className="text-xs leading-5 text-muted-foreground">If you close this window, you need to create a new password to see it again.</p>
  </>
}
