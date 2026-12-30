import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { DataList } from '@/components/data-list'
import { DisabledHint } from '@/components/disabled-hint'
import { PageHeader } from '@/components/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { apiCall, apiJSON, ApiError } from '@/lib/api'
import { dialString, isOwnAdmin, type TenantLink } from '@/lib/links'
import { useSession } from '@/lib/session'
import type { ExtensionItem } from '@/types'

const linksKey = ['tenantLinks'] as const
const adminOnly = 'Only this tenant’s owners and admins can do this'

// Choices the gateway saved but could not write to Asterisk. It does not report
// this again, so the retry is kept while the console stays loaded. Keyed by both
// tenant and link, because the two sides of a link share its id.
const unwritten = new Set<string>()

// The gateway's 404 has no reason of its own, only "404 page not found".
const message = (error: unknown, fallback: string, notFound = 'This link no longer exists.') => {
  if (error instanceof ApiError && error.status === 404) return notFound
  return error instanceof Error && error.message ? error.message : fallback
}
const peerLabel = (link: TenantLink) => link.peerName || `Tenant ${link.peerNumber}`

function Problem({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{children}</p>
}

export function TenantLinksPage() {
  const { me, tenant, platformAdmin } = useSession()
  const queryClient = useQueryClient()
  // Memberships, not the role: a platform admin looks like an owner everywhere.
  const ownAdmin = !!tenant && isOwnAdmin(me?.memberships ?? [], tenant.id)
  const canView = ownAdmin || platformAdmin
  const blocked = ownAdmin ? '' : adminOnly

  const [number, setNumber] = useState('')
  const [requestError, setRequestError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [revoking, setRevoking] = useState<TenantLink | null>(null)
  const [revokeError, setRevokeError] = useState('')

  const linksQuery = useQuery({
    queryKey: linksKey,
    enabled: canView,
    queryFn: () => apiJSON<TenantLink[]>('/v1/tenant-links', { failure: 'Could not load the tenant links.' }),
  })
  const extensionsQuery = useQuery({
    queryKey: ['extensions'],
    enabled: canView,
    queryFn: () => apiJSON<ExtensionItem[]>('/v1/extensions', { failure: 'Could not load extensions.' }),
  })
  const links = linksQuery.data ?? []
  const incoming = links.filter(link => link.state === 'pending' && link.direction === 'incoming')
  const outgoing = links.filter(link => link.state === 'pending' && link.direction === 'outgoing')
  const linked = links.filter(link => link.state !== 'pending')
  const refresh = () => queryClient.invalidateQueries({ queryKey: linksKey })

  const request = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true); setRequestError(''); setError('')
    try {
      await apiCall('/v1/tenant-links', { method: 'POST', body: { tenantNumber: Number(number) }, failure: 'Could not send the request. Try again.' })
      toast.success(`Request sent to tenant ${number}.`)
      setNumber('')
    } catch (problem) {
      setRequestError(message(problem, 'Could not send the request. Try again.', 'No tenant has that number.'))
    } finally {
      await refresh()
      setBusy(false)
    }
  }
  const accept = async (link: TenantLink) => {
    setBusy(true); setError('')
    try {
      await apiCall(`/v1/tenant-links/${link.id}/accept`, { method: 'POST', failure: 'Could not accept the request. Try again.' })
      toast.success(`Linked with ${peerLabel(link)}. Now choose which extensions they may call.`)
    } catch (problem) {
      setError(message(problem, 'Could not accept the request. Try again.'))
    } finally {
      await refresh()
      setBusy(false)
    }
  }
  const withdraw = async (link: TenantLink) => {
    setBusy(true); setError('')
    const failure = 'Could not remove the request. Try again.'
    try {
      await apiCall(`/v1/tenant-links/${link.id}`, { method: 'DELETE', failure })
      toast.success(link.direction === 'incoming' ? `Request from ${peerLabel(link)} rejected.` : `Request to tenant ${link.peerNumber} cancelled.`)
    } catch (problem) {
      setError(message(problem, failure))
    } finally {
      await refresh()
      setBusy(false)
    }
  }
  const revoke = async (link: TenantLink) => {
    setBusy(true); setError(''); setRevokeError('')
    const failure = 'Could not revoke the link. Try again.'
    try {
      await apiCall(`/v1/tenant-links/${link.id}`, { method: 'DELETE', failure })
      setRevoking(null)
      toast.success(`Link with ${peerLabel(link)} revoked.`)
    } catch (problem) {
      // 502: the link is revoked but still listed, so the retry is on the page.
      // 404: the other side got there first, so there is nothing left to confirm.
      if (link.state === 'revoked' || problem instanceof ApiError && (problem.status === 502 || problem.status === 404)) {
        setRevoking(null)
        setError(message(problem, failure))
      } else {
        setRevokeError(message(problem, failure))
      }
    } finally {
      await refresh()
      setBusy(false)
    }
  }

  const loading = canView && (linksQuery.isPending || extensionsQuery.isPending)
  const loadError = linksQuery.error?.message || extensionsQuery.error?.message

  return <section className="space-y-6 py-6">
    <div>
      <PageHeader title="Tenant links" description={<>Let people here and in another tenant call each other. This tenant is number <span className="font-mono text-foreground">{tenant?.number}</span>.</>} />
      {!ownAdmin && <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
        {platformAdmin
          ? 'You are not an owner or admin of this tenant, so you can revoke a link but not request, accept or choose extensions.'
          : 'Only this tenant’s owners and admins can see and manage its links.'}
      </p>}
    </div>
    {loadError && <Problem>{loadError}</Problem>}
    {error && <Problem>{error}</Problem>}

    {incoming.length > 0 && <Card className="shadow-none">
      <CardHeader><CardTitle><h2>Requests for you</h2></CardTitle><CardDescription>Nothing can be called until you accept and each side chooses extensions.</CardDescription></CardHeader>
      <CardContent>
        <DataList label="Requests for you" rows={incoming} rowKey={link => link.id}
          columns={[{ header: 'Tenant', cell: link => <span className="font-medium">{peerLabel(link)}</span> }, { header: 'Number', cell: link => <span className="font-mono">{link.peerNumber}</span> }]}
          title={peerLabel}
          details={link => <span>Tenant <span className="font-mono">{link.peerNumber}</span></span>}
          actions={link => <div className="flex justify-end gap-2">
            <DisabledHint reason={blocked}><Button size="sm" disabled={busy || !ownAdmin} aria-label={`Accept ${peerLabel(link)}`} onClick={() => void accept(link)}>Accept</Button></DisabledHint>
            <DisabledHint reason={blocked}><Button size="sm" variant="outline" disabled={busy || !ownAdmin} aria-label={`Reject ${peerLabel(link)}`} onClick={() => void withdraw(link)}>Reject</Button></DisabledHint>
          </div>} />
      </CardContent>
    </Card>}

    <Card className="shadow-none">
      <CardContent>
        <form onSubmit={event => void request(event)}>
          <Field data-invalid={requestError ? true : undefined}>
            <FieldLabel htmlFor="tenant-link-number">Tenant number</FieldLabel>
            <div className="flex flex-wrap items-center gap-2">
              <Input id="tenant-link-number" className="w-32 font-mono" inputMode="numeric" autoComplete="off" value={number} disabled={!ownAdmin}
                aria-invalid={requestError ? true : undefined} aria-describedby="tenant-link-number-help"
                onChange={event => { setNumber(event.target.value.replace(/\D/g, '').slice(0, 3)); setRequestError('') }} />
              <DisabledHint reason={blocked}><Button type="submit" disabled={busy || !ownAdmin || !Number(number)}>Send request</Button></DisabledHint>
            </div>
            <FieldDescription id="tenant-link-number-help">Ask an admin of the other tenant for its number. They have to accept.</FieldDescription>
            <FieldError>{requestError}</FieldError>
          </Field>
        </form>
      </CardContent>
    </Card>

    {loading && <div role="status" aria-label="Loading" className="space-y-3"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>}

    {outgoing.length > 0 && <Card className="shadow-none">
      <CardHeader><CardTitle><h2>Sent requests</h2></CardTitle><CardDescription>Waiting for the other tenant. Its name shows once it accepts.</CardDescription></CardHeader>
      <CardContent>
        <DataList label="Sent requests" rows={outgoing} rowKey={link => link.id}
          columns={[{ header: 'Tenant', cell: link => <span className="font-medium">{peerLabel(link)}</span> }, { header: 'State', cell: () => <Badge variant="outline" className="text-muted-foreground">Waiting</Badge> }]}
          title={peerLabel}
          details={() => <Badge variant="outline" className="text-muted-foreground">Waiting</Badge>}
          actions={link => <DisabledHint reason={blocked}><Button size="sm" variant="outline" disabled={busy || !ownAdmin} aria-label={`Cancel request to tenant ${link.peerNumber}`} onClick={() => void withdraw(link)}>Cancel</Button></DisabledHint>} />
      </CardContent>
    </Card>}

    {!loading && !loadError && canView && links.length === 0 && <p className="text-sm text-muted-foreground">No links yet. Once two tenants are linked, a person dials <span className="font-mono">*tenant number*extension</span>.</p>}

    {!loading && linked.map(link => <Card key={link.id} className="shadow-none" role="region" aria-label={`Link with ${peerLabel(link)}`}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 [overflow-wrap:anywhere]">{peerLabel(link)}</h2>
          {link.state === 'revoked' && <Badge variant="outline" className="border-fault/30 text-fault">Not yet blocked</Badge>}
        </CardTitle>
        <CardDescription>Tenant <span className="font-mono">{link.peerNumber}</span></CardDescription>
        <CardAction>
          {link.state === 'revoked'
            ? <Button size="sm" variant="destructive" disabled={busy} onClick={() => void revoke(link)}>Revoke again</Button>
            : <Button size="sm" variant="outline" disabled={busy} aria-label={`Revoke link with ${peerLabel(link)}`} onClick={() => { setRevokeError(''); setRevoking(link) }}>Revoke</Button>}
        </CardAction>
      </CardHeader>
      <CardContent>
        {link.state === 'revoked'
          ? <p className="max-w-2xl text-sm text-muted-foreground">The link is revoked, but Asterisk could not be updated, so calls may still connect. Revoke again to block them.</p>
          : tenant && <AcceptedLink link={link} tenantId={tenant.id} tenantNumber={tenant.number} extensions={extensionsQuery.data ?? []} ownAdmin={ownAdmin} />}
      </CardContent>
    </Card>)}

    <ConfirmDialog open={revoking !== null} onOpenChange={open => { if (!open) setRevoking(null) }} busy={busy} error={revokeError}
      title={`Revoke the link with ${revoking ? peerLabel(revoking) : ''}?`}
      description="Neither tenant will be able to start a new call to the other. Calls in progress finish. To link again, one side has to send a new request."
      confirmLabel="Revoke link" onConfirm={() => { if (revoking) void revoke(revoking) }} />
  </section>
}

/** Both directions of one accepted link: what they may call here, and what this tenant may dial there. */
function AcceptedLink({ link, tenantId, tenantNumber, extensions, ownAdmin }: {
  link: TenantLink
  tenantId: string
  tenantNumber: number
  extensions: ExtensionItem[]
  ownAdmin: boolean
}) {
  const queryClient = useQueryClient()
  const key = `${tenantId}:${link.id}`
  // Null until something is ticked, so the list follows the server.
  const [draft, setDraft] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const chosen = draft ?? link.myExtensionIds
  const selected = extensions.filter(extension => chosen.includes(extension.id)).map(extension => extension.id)
  const changed = draft !== null && (selected.length !== link.myExtensionIds.length || selected.some(id => !link.myExtensionIds.includes(id)))
  const retry = unwritten.has(key)

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true); setError('')
    const failure = 'Could not save the extensions. Try again.'
    let saved = false
    try {
      await apiCall(`/v1/tenant-links/${link.id}/extensions`, { method: 'PUT', body: { extensionIds: selected }, failure })
      unwritten.delete(key)
      saved = true
      toast.success(selected.length ? `Saved which extensions ${peerLabel(link)} may call.` : `${peerLabel(link)} may no longer call any extension.`)
    } catch (problem) {
      // 502: saved, but not yet in Asterisk. The same request again repairs it.
      if (problem instanceof ApiError && problem.status === 502) { unwritten.add(key); saved = true }
      setError(message(problem, failure))
    } finally {
      await queryClient.invalidateQueries({ queryKey: linksKey })
      if (saved) setDraft(null)
      setBusy(false)
    }
  }

  return <div className="grid gap-8 xl:grid-cols-2">
    <form onSubmit={event => void save(event)} className="min-w-0 space-y-3">
      <FieldSet className="gap-0">
        <FieldLegend variant="label" className="mb-1">Extensions they may call</FieldLegend>
        <FieldDescription className="mb-1">They dial <span className="font-mono whitespace-nowrap">{dialString(tenantNumber, 'extension')}</span> to reach the ones you tick.</FieldDescription>
        {extensions.length === 0 && <FieldDescription>This tenant has no extensions yet.</FieldDescription>}
        <FieldGroup data-slot="checkbox-group" className="gap-3">
          {extensions.map(extension => {
            const id = `${link.id}-${extension.id}`
            return <Field key={extension.id} orientation="horizontal" data-disabled={!ownAdmin || undefined}>
              <Checkbox id={id} checked={selected.includes(extension.id)} disabled={busy || !ownAdmin}
                onCheckedChange={checked => { setError(''); setDraft(checked === true ? [...selected, extension.id] : selected.filter(value => value !== extension.id)) }} />
              <FieldLabel htmlFor={id} className="min-w-0 font-normal [overflow-wrap:anywhere]"><span className="font-mono">{extension.number}</span>{extension.name}</FieldLabel>
            </Field>
          })}
        </FieldGroup>
      </FieldSet>
      {(error || retry) && <Problem>{error || 'The choice is saved, but Asterisk was not updated. A removed extension may still be callable.'}</Problem>}
      <div className="flex flex-wrap items-center gap-3">
        <DisabledHint reason={ownAdmin ? '' : adminOnly}>
          <Button type="submit" size="sm" disabled={busy || !ownAdmin || !changed && !retry}>{busy ? 'Saving…' : retry && !changed ? 'Try again' : 'Save'}</Button>
        </DisabledHint>
        {changed && <span role="status" className="text-xs text-muted-foreground">Not saved yet</span>}
      </div>
    </form>
    <div className="min-w-0 space-y-3">
      <h3 className="text-sm font-medium">You can call</h3>
      {link.peerExtensions.length === 0
        ? <p className="text-sm text-muted-foreground">{peerLabel(link)} has not chosen any extension yet.</p>
        : <>
          <ul className="divide-y divide-border">
            {link.peerExtensions.map(extension => <li key={extension.number} className="flex flex-wrap items-baseline gap-x-3 py-2 first:pt-0">
              <span className="font-mono font-medium">{dialString(link.peerNumber, extension.number)}</span>
              <span className="min-w-0 [overflow-wrap:anywhere]">{extension.name}</span>
            </li>)}
          </ul>
          <p className="text-xs leading-5 text-muted-foreground">An extension with no phone switched on cannot be dialled.</p>
        </>}
    </div>
  </div>
}
