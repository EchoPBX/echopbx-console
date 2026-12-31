import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { gatewayFetch } from '@/services/gateway'
import type { SIPTrunkItem } from '@/types'

/** Adds or edits a SIP carrier: where it is and how the two sides identify each other. */
export function CarrierForm({ carrier, onSaved, onCancel }: { carrier: SIPTrunkItem | null; onSaved: () => void | Promise<void>; onCancel: () => void }) {
  const [name, setName] = useState(carrier?.name ?? '')
  const [provider, setProvider] = useState<string>(carrier?.provider ?? 'twilio')
  const [sipDomain, setSipDomain] = useState(carrier?.sipDomain ?? '')
  const [outboundProxy, setOutboundProxy] = useState(carrier?.outboundProxy ?? '')
  const [authType, setAuthType] = useState<string>(carrier?.authType ?? 'ip_acl')
  const [authUsername, setAuthUsername] = useState(carrier?.authUsername ?? '')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const credentials = authType === 'credentials'
  const ready = name.trim() !== '' && sipDomain.trim() !== '' && (!credentials || (authUsername.trim() !== '' && (!!carrier || password.length >= 12)))

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      const response = await gatewayFetch(carrier ? `/v1/sip-trunks/${carrier.id}` : '/v1/sip-trunks', {
        method: carrier ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, provider, sipDomain, outboundProxy, authType, authUsername: credentials ? authUsername : '', password: credentials ? password : '' }),
      })
      if (!response.ok) throw new Error((await response.text()).trim() || 'Could not save the carrier.')
      await onSaved()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save the carrier.')
    } finally {
      setBusy(false)
    }
  }

  return <form onSubmit={event => void save(event)}>
    <FieldGroup className="gap-4">
      {error && <p role="alert" className="rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}
      <Field>
        <FieldLabel htmlFor="carrier-name">Connection name</FieldLabel>
        <Input id="carrier-name" value={name} onChange={event => setName(event.target.value)} placeholder="Twilio Support" required maxLength={100} />
      </Field>
      <Field>
        <FieldLabel htmlFor="carrier-provider">Provider</FieldLabel>
        <Select value={provider} onValueChange={setProvider}>
          <SelectTrigger id="carrier-provider" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="twilio">Twilio SIP Domain</SelectItem><SelectItem value="generic">Other SIP provider</SelectItem></SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel htmlFor="carrier-domain">SIP domain</FieldLabel>
        <Input id="carrier-domain" className="font-mono" value={sipDomain} onChange={event => setSipDomain(event.target.value)} placeholder="example.sip.twilio.com" required autoComplete="off" />
        <FieldDescription>A hostname only, without sip:, port or path.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="carrier-proxy">Outbound proxy (optional)</FieldLabel>
        <Input id="carrier-proxy" className="font-mono" value={outboundProxy} onChange={event => setOutboundProxy(event.target.value)} placeholder="proxy.example.com" autoComplete="off" />
      </Field>
      <Field>
        <FieldLabel htmlFor="carrier-auth">Authentication</FieldLabel>
        <Select value={authType} onValueChange={setAuthType}>
          <SelectTrigger id="carrier-auth" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="ip_acl">IP allowlist</SelectItem><SelectItem value="credentials">Username and password</SelectItem></SelectContent>
        </Select>
      </Field>
      {credentials && <>
        <Field>
          <FieldLabel htmlFor="carrier-username">Authentication username</FieldLabel>
          <Input id="carrier-username" value={authUsername} onChange={event => setAuthUsername(event.target.value)} required autoComplete="off" />
        </Field>
        <Field>
          <FieldLabel htmlFor="carrier-password">{carrier ? 'New password (optional)' : 'Password'}</FieldLabel>
          <Input id="carrier-password" type="password" value={password} onChange={event => setPassword(event.target.value)} required={!carrier} minLength={12} autoComplete="new-password" placeholder={carrier ? 'Leave blank to keep the current one' : '12 or more characters'} />
        </Field>
      </>}
      <div className="flex gap-2">
        <Button type="submit" className="flex-1" disabled={busy || !ready}>{busy ? 'Saving…' : carrier ? 'Save carrier' : 'Add carrier'}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">Calls go out through a carrier from a “Call outside” block in a call flow. Incoming calls from carriers are not handled yet.</p>
    </FieldGroup>
  </form>
}
