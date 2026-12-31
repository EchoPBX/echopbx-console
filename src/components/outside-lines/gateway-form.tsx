import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { gatewayFetch } from '@/services/gateway'
import type { GatewayItem } from '@/types'

export function GatewayForm({ gateway, onSaved, onCancel }: { gateway: GatewayItem | null; onSaved: () => void | Promise<void>; onCancel: () => void }) {
  const [name, setName] = useState(gateway?.name ?? '')
  const [model, setModel] = useState<GatewayItem['model']>(gateway?.model ?? 'gxw4108')
  const [ports, setPorts] = useState(String(gateway?.ports ?? 8))
  const count = model === 'gxw4108' ? 8 : Number(ports)
  const ready = name.trim() !== '' && count >= 1 && count <= 32
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      const response = await gatewayFetch(gateway ? `/v1/gateways/${gateway.id}` : '/v1/gateways', {
        method: gateway ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, model, ports: count }),
      })
      if (!response.ok) throw new Error((await response.text()).trim() || 'Could not save the gateway.')
      await onSaved()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save the gateway.')
    } finally {
      setBusy(false)
    }
  }
  return <form onSubmit={event => void save(event)}>
    <FieldGroup className="gap-4">
      {error && <p role="alert" className="rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}
      <Field>
        <FieldLabel htmlFor="gateway-name">Gateway name</FieldLabel>
        <Input id="gateway-name" value={name} onChange={event => setName(event.target.value)} placeholder="Office gateway" required maxLength={60} autoComplete="off" />
        <FieldDescription>Say where the device is, so you can tell two apart.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="gateway-model">Model</FieldLabel>
        <Select value={model} onValueChange={value => setModel(value as GatewayItem['model'])}>
          <SelectTrigger id="gateway-model" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="gxw4108">Grandstream GXW4108</SelectItem><SelectItem value="other">Other gateway</SelectItem></SelectContent>
        </Select>
        <FieldDescription>{model === 'gxw4108' ? '8 ports, with instructions for where to type each value.' : 'Any analog gateway that gives each port its own SIP account.'}</FieldDescription>
      </Field>
      {model === 'other' && <Field>
        <FieldLabel htmlFor="gateway-ports">Number of ports</FieldLabel>
        <Input id="gateway-ports" className="font-mono" value={ports} onChange={event => setPorts(event.target.value.replace(/\D/g, '').slice(0, 2))} inputMode="numeric" required aria-describedby="gateway-ports-help" />
        <FieldDescription id="gateway-ports-help">From 1 to 32.</FieldDescription>
      </Field>}
      <div className="flex gap-2">
        <Button type="submit" className="flex-1" disabled={busy || !ready}>{busy ? 'Saving…' : gateway ? 'Save gateway' : 'Add gateway'}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
    </FieldGroup>
  </form>
}
