import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { gatewayFetch } from '@/services/gateway'
import type { ExtensionItem } from '@/types'

export function ExtensionDetailRoute() {
  const { extensionID = '' } = useParams()
  return <ExtensionDetailPage extensionID={extensionID} />
}

export function ExtensionDetailPage({ extensionID }: { extensionID: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const query = useQuery({
    queryKey: ['extensions'],
    queryFn: async () => {
      const response = await gatewayFetch('/v1/extensions', { credentials: 'same-origin' })
      if (!response.ok) throw new Error('You need an administrator account to view extension details.')
      return response.json() as Promise<ExtensionItem[]>
    },
  })
  const extension = query.data?.find(item => item.id === extensionID)
  const removeExtension = async () => {
    if (!extension) return
    if (!window.confirm(`Delete extension ${extension.number}? It is removed from EchoPBX and from Asterisk, including its dialplan route.`)) return
    setBusy(true); setActionError('')
    try {
      const response = await gatewayFetch(`/v1/extensions/${extension.id}`, { method: 'DELETE', credentials: 'same-origin' })
      if (!response.ok) throw new Error((await response.text()).trim() || 'Could not delete this extension.')
      await queryClient.invalidateQueries({ queryKey: ['extensions'] })
      navigate('/extensions')
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'Could not delete this extension.')
      setBusy(false)
    }
  }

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
          <div className="flex items-center gap-3">
            <Badge variant="outline" className={extension.provisioningState === 'active' ? 'border-connected/30 text-connected' : extension.provisioningState === 'error' ? 'border-fault/30 text-fault' : 'text-muted-foreground'}>{extension.provisioningState || 'active'}</Badge>
            <Button variant="outline" className="text-fault" disabled={busy} onClick={() => void removeExtension()}>Delete extension</Button>
          </div>
        </div>
        {actionError && <p role="alert" className="mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{actionError}</p>}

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

export function DetailValue({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return <div className="grid gap-1 border-b border-border/70 pb-3 last:border-0 last:pb-0 sm:grid-cols-[145px_minmax(0,1fr)] sm:items-start">
    <span className="text-muted-foreground">{label}</span><span className={mono ? 'font-mono text-xs' : 'font-medium'}>{value}</span>
  </div>
}
