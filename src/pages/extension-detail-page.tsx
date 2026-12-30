import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { SipPasswordDialog } from '@/components/sip-password-dialog'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { PageHeader } from '@/components/page-header'
import { toast } from 'sonner'
import { asteriskEndpoint } from '@/lib/endpoints'
import { hasSoftphone } from '@/lib/extensions'
import { useSession } from '@/lib/session'
import { gatewayFetch } from '@/services/gateway'
import type { ExtensionItem, SipAccount } from '@/types'

type PhoneSwitch = 'softphoneEnabled' | 'externalSipEnabled'

export function ExtensionDetailRoute() {
  const { extensionID = '' } = useParams()
  return <ExtensionDetailPage extensionID={extensionID} />
}

export function ExtensionDetailPage({ extensionID }: { extensionID: string }) {
  const navigate = useNavigate()
  const { tenant } = useSession()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [name, setName] = useState('')
  // Shown inside the Phone access card, next to the control that failed.
  const [phoneError, setPhoneError] = useState('')
  const [outsideError, setOutsideError] = useState<{ message: string; value: boolean } | null>(null)
  const sipButton = useRef<HTMLButtonElement>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  // A switch turned off asks first. The request is sent only from the confirmation.
  const [pendingSwitch, setPendingSwitch] = useState<PhoneSwitch | null>(null)
  // Held in component state only, for the open dialog. Not in the query cache or storage.
  const [sipAccount, setSipAccount] = useState<SipAccount | null>(null)
  const query = useQuery({
    queryKey: ['extensions'],
    queryFn: async () => {
      const response = await gatewayFetch('/v1/extensions', { credentials: 'same-origin' })
      if (!response.ok) throw new Error('You need an administrator account to view extension details.')
      return response.json() as Promise<ExtensionItem[]>
    },
  })
  const extension = query.data?.find(item => item.id === extensionID)
  useEffect(() => {
    if (extension) setName(extension.name)
  }, [extension])
  const removeExtension = async () => {
    if (!extension) return
    setBusy(true); setActionError('')
    try {
      const response = await gatewayFetch(`/v1/extensions/${extension.id}`, { method: 'DELETE', credentials: 'same-origin' })
      if (!response.ok) throw new Error(await failureText(response, 'Could not delete this extension.'))
      setConfirmOpen(false)
      toast.success(`Extension ${extension.number} deleted.`)
      await queryClient.invalidateQueries({ queryKey: ['extensions'] })
      navigate('/extensions')
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'Could not delete this extension.')
      // A refused delete may already have switched outside calls off.
      await queryClient.invalidateQueries({ queryKey: ['extensions'] })
      setBusy(false)
    }
  }
  const saveName = async () => {
    if (!extension) return
    const next = name.trim()
    if (!next || next === extension.name) return
    setBusy(true); setActionError('')
    try {
      const response = await gatewayFetch(`/v1/extensions/${extension.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: next }) })
      if (!response.ok) throw new Error(await failureText(response, 'Could not save the display name.'))
      await queryClient.invalidateQueries({ queryKey: ['extensions'] })
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'Could not save the display name.')
    } finally {
      setBusy(false)
    }
  }
  const patchExtension = async (body: Partial<Record<PhoneSwitch | 'outsideCallsEnabled' | 'name', boolean | string>>, failure: string) => {
    if (!extension) return false
    const response = await gatewayFetch(`/v1/extensions/${extension.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) })
    if (!response.ok) {
      // 502: the switches were saved but Asterisk was not updated. Re-fetch so the page shows the saved state and the error.
      if (response.status === 502) await queryClient.invalidateQueries({ queryKey: ['extensions'] })
      throw new Error(await failureText(response, failure))
    }
    await queryClient.invalidateQueries({ queryKey: ['extensions'] })
    return true
  }
  const setSwitch = async (field: PhoneSwitch, next: boolean) => {
    setBusy(true); setPhoneError('')
    try {
      await patchExtension({ [field]: next }, 'Could not save this setting.')
      setPendingSwitch(null)
    } catch (reason) {
      setPhoneError(reason instanceof Error ? reason.message : 'Could not save this setting.')
    } finally {
      setBusy(false)
    }
  }
  const setOutsideCalls = async (next: boolean) => {
    setBusy(true); setOutsideError(null)
    try {
      await patchExtension({ outsideCallsEnabled: next }, 'Could not save this setting.')
    } catch (reason) {
      setOutsideError({ message: reason instanceof Error ? reason.message : 'Could not save this setting.', value: next })
    } finally {
      setBusy(false)
    }
  }
  const createSipPassword = async () => {
    if (!extension) return
    setBusy(true); setPhoneError('')
    try {
      const response = await gatewayFetch(`/v1/extensions/${extension.id}/sip-account`, { method: 'POST', credentials: 'same-origin', headers: { Accept: 'application/json' } })
      if (!response.ok) throw new Error(await failureText(response, 'Could not create a SIP password. Try again.'))
      setSipAccount(await response.json() as SipAccount)
    } catch (reason) {
      setPhoneError(reason instanceof Error ? reason.message : 'Could not create a SIP password. Try again.')
    } finally {
      setBusy(false)
    }
  }

  // Applies the saved switches to Asterisk again after a failed update.
  const retryProvisioning = async () => {
    if (!extension) return
    setBusy(true); setPhoneError('')
    try {
      const response = await gatewayFetch(`/v1/extensions/${extension.id}/provision`, { method: 'POST', credentials: 'same-origin' })
      if (!response.ok) throw new Error(await failureText(response, 'Could not provision this extension.'))
      await queryClient.invalidateQueries({ queryKey: ['extensions'] })
      toast.success('Asterisk updated.')
    } catch (reason) {
      setPhoneError(reason instanceof Error ? reason.message : 'Could not provision this extension.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="py-6">
    {query.isPending ? <p className="mt-8 text-sm text-muted-foreground">Loading extension details…</p>
      : query.error ? <p role="alert" className="mt-6 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{query.error.message}</p>
      : !extension ? <p role="status" className="mt-6 rounded-lg border border-border p-4 text-sm text-muted-foreground">This extension was not found or is disabled.</p>
      : <>
        <PageHeader title={extension.number} mono description={extension.name} action={<>
          <Badge variant="outline" className={extension.provisioningState === 'active' ? 'border-connected/30 text-connected' : extension.provisioningState === 'error' ? 'border-fault/30 text-fault' : 'text-muted-foreground'}>{extension.provisioningState || 'active'}</Badge>
          <Button variant="outline" className="text-fault" disabled={busy} onClick={() => { setActionError(''); setConfirmOpen(true) }}>Delete extension</Button>
        </>} />
        {actionError && <p role="alert" className="mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{actionError}</p>}

        <div className="mt-7 grid gap-5 lg:grid-cols-2">
          <Card className="shadow-none">
            <CardHeader><CardTitle className="text-base">Extension</CardTitle><CardDescription>EchoPBX identity and provisioning state.</CardDescription></CardHeader>
            <CardContent className="space-y-4 text-sm">
              <DetailValue label="Number" value={extension.number} mono />
              <form className="grid gap-2 border-b border-border/70 pb-3 sm:grid-cols-[145px_minmax(0,1fr)] sm:items-center" onSubmit={(event) => { event.preventDefault(); void saveName() }}>
                <label htmlFor="extension-name" className="text-muted-foreground">Display name</label>
                <div className="flex gap-2">
                  <Input id="extension-name" value={name} maxLength={100} onChange={(event) => setName(event.target.value)} />
                  <Button type="submit" size="sm" disabled={busy || !name.trim() || name.trim() === extension.name}>Save</Button>
                </div>
              </form>
              <DetailValue label="Provisioning" value={extension.provisioningState || 'active'} />
              <DetailValue label="Asterisk endpoint" value={tenant ? asteriskEndpoint(extension.number, tenant.number) : '—'} mono />
              <DetailValue label="SIP authentication" value="Generated and stored encrypted. Only an external phone password is shown, once." />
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

        <Card className="mt-5 shadow-none">
          <CardHeader><CardTitle className="text-base">Phone access</CardTitle><CardDescription>Choose how phones may use this extension. Changes take effect in Asterisk right away.</CardDescription></CardHeader>
          <CardContent className="space-y-5 text-sm">
            {phoneError && <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-fault/30 bg-fault/5 p-3 text-fault sm:flex-row sm:items-center">
              <p className="min-w-0 sm:flex-1">{phoneError}</p>
              {extension.provisioningState === 'error' && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void retryProvisioning()}>Retry provisioning</Button>}
            </div>}
            <div className="flex items-start gap-4 border-b border-border/70 pb-4">
              <div className="min-w-0 flex-1">
                <label htmlFor="softphone-enabled" className="font-medium">Web phone</label>
                <p id="softphone-enabled-hint" className="mt-1 text-muted-foreground">Users assigned to this extension can use it in the EchoPBX web phone. Turning it off closes their open phone connections. Calls in progress are not hung up.</p>
              </div>
              <Switch id="softphone-enabled" aria-describedby="softphone-enabled-hint" checked={hasSoftphone(extension)} disabled={busy} onCheckedChange={(checked) => { setPhoneError(''); if (checked) void setSwitch('softphoneEnabled', true); else setPendingSwitch('softphoneEnabled') }} />
            </div>
            <div className="flex items-start gap-4 border-b border-border/70 pb-4">
              <div className="min-w-0 flex-1">
                <label htmlFor="external-sip-enabled" className="font-medium">External SIP phone</label>
                <p id="external-sip-enabled-hint" className="mt-1 text-muted-foreground">Lets a desk phone or other SIP app register with a SIP password. The password is shown once, when you create it. Turning this off discards the password, so phones using it stop registering.</p>
              </div>
              <Switch id="external-sip-enabled" aria-describedby="external-sip-enabled-hint" checked={extension.externalSipEnabled === true} disabled={busy} onCheckedChange={(checked) => { setPhoneError(''); if (checked) void setSwitch('externalSipEnabled', true); else setPendingSwitch('externalSipEnabled') }} />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button ref={sipButton} aria-describedby="sip-password-hint" variant="outline" disabled={busy || extension.externalSipEnabled !== true} onClick={() => { setPhoneError(''); void createSipPassword() }}>New SIP password</Button>
              <p id="sip-password-hint" className="text-xs leading-5 text-muted-foreground">{extension.externalSipEnabled === true ? 'Creating a new password replaces the previous one at once, so phones using the old one stop working until they are updated.' : 'Turn on the external SIP phone above to create a password.'}</p>
            </div>
            <p className="border-t border-border pt-4 text-xs leading-5 text-muted-foreground">Unassigning a user from this extension, removing a user, or changing a role so it no longer allows registering extensions or placing calls rotates the SIP passwords on this extension and disconnects its phones. Other users assigned to it must have their web phone fetch its settings again.</p>
          </CardContent>
        </Card>

        <Card className="mt-5 shadow-none">
          <CardContent className="space-y-4 text-sm">
            {outsideError && <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-fault/30 bg-fault/5 p-3 text-fault sm:flex-row sm:items-center">
              <p className="min-w-0 sm:flex-1">{outsideError.message}</p>
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void setOutsideCalls(outsideError.value)}>Try again</Button>
            </div>}
            <div className="flex items-start gap-4">
              <div className="min-w-0 flex-1">
                <label htmlFor="outside-calls" className="text-base font-medium">Outside calls</label>
                <p id="outside-calls-hint" className="mt-1 text-muted-foreground">Dial 0 before the number. Calls use this tenant's lines.</p>
              </div>
              <Switch id="outside-calls" aria-describedby="outside-calls-hint" checked={extension.outsideCallsEnabled === true} disabled={busy} onCheckedChange={(checked) => void setOutsideCalls(checked)} />
            </div>
          </CardContent>
        </Card>
      </>}
    {extension && <SipPasswordDialog account={sipAccount} onClose={() => setSipAccount(null)} returnFocus={sipButton} />}
    {extension && <ConfirmDialog open={pendingSwitch !== null} onOpenChange={open => { if (!open) setPendingSwitch(null) }} busy={busy} error={phoneError} title={pendingSwitch === 'softphoneEnabled' ? `Turn off the web phone on ${extension.number}?` : `Turn off the external SIP phone on ${extension.number}?`} description={pendingSwitch === 'softphoneEnabled' ? 'Users assigned to this extension lose the web phone on it, and their open phone connections close.' : 'The SIP password for external phones is discarded, so those phones stop registering.'} confirmLabel={pendingSwitch === 'softphoneEnabled' ? 'Turn off web phone' : 'Turn off external SIP'} onConfirm={() => { if (pendingSwitch) void setSwitch(pendingSwitch, false) }} />}
    {extension && <ConfirmDialog open={confirmOpen} onOpenChange={open => { if (!open) setConfirmOpen(false) }} busy={busy} error={actionError} title={`Delete extension ${extension.number}?`} description="It is removed from EchoPBX and from Asterisk, including its dialplan route." confirmLabel="Delete extension" onConfirm={() => void removeExtension()} />}
  </section>
}

async function failureText(response: Response, fallback: string) {
  const body = (await response.text()).trim()
  if (!body || body.startsWith('<!')) return fallback
  return body
}

export function DetailValue({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return <div className="grid gap-1 border-b border-border/70 pb-3 last:border-0 last:pb-0 sm:grid-cols-[145px_minmax(0,1fr)] sm:items-start">
    <span className="text-muted-foreground">{label}</span><span className={mono ? 'font-mono text-xs' : 'font-medium'}>{value}</span>
  </div>
}
