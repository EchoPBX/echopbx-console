import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { toast } from 'sonner'
import { asteriskEndpoint } from '@/lib/endpoints'
import { useSession } from '@/lib/session'
import { gatewayFetch } from '@/services/gateway'
import type { ExtensionItem } from '@/types'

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
  const [confirmOpen, setConfirmOpen] = useState(false)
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

  return <section className="py-8">
    {query.isPending ? <p className="mt-8 text-sm text-muted-foreground">Loading extension details…</p>
      : query.error ? <p role="alert" className="mt-6 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{query.error.message}</p>
      : !extension ? <p role="status" className="mt-6 rounded-lg border border-border p-4 text-sm text-muted-foreground">This extension was not found or is disabled.</p>
      : <>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">{extension.number}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{extension.name}</p>
          </div>
          <div className="flex items-center gap-3">
            <Badge variant="outline" className={extension.provisioningState === 'active' ? 'border-connected/30 text-connected' : extension.provisioningState === 'error' ? 'border-fault/30 text-fault' : 'text-muted-foreground'}>{extension.provisioningState || 'active'}</Badge>
            <Button variant="outline" className="text-fault" disabled={busy} onClick={() => { setActionError(''); setConfirmOpen(true) }}>Delete extension</Button>
          </div>
        </div>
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
