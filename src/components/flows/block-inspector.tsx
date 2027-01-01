import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { blockLabels, variableName, weekdays, type FlowBlock } from '@/lib/flows'
import type { ExtensionItem, SIPTrunkItem } from '@/types'

const dayNames: Record<string, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' }

const help: Record<FlowBlock['type'], string> = {
  start: 'Calls to the flow’s number, and to outside lines pointed at it, begin here.',
  ring: 'Everyone chosen rings at once. The first to answer takes the call.',
  menu: 'Waits for a key. Drag from a key to choose what it does.',
  ask: 'Plays a prompt, collects a set number of digits and saves them in a variable.',
  call: 'Dials a fixed number through one of your lines. Only extensions with outside calls on get through.',
  if: 'Takes one way or the other. Connect a way back to an earlier block to make a loop.',
  repeat: 'Goes round again a set number of times, then carries on. Connect “Go again” back to an earlier block.',
  hours: 'Sends the call one way while you are open and another while you are closed.',
  play: 'Answers the call and plays a sound.',
  hangup: 'Ends the call.',
}

export function BlockInspector({ block, extensions, lines, variables, incoming, onChange, onRemove }: {
  block: FlowBlock
  extensions: ExtensionItem[]
  lines: SIPTrunkItem[]
  variables: string[]
  /** The PSTN lines that can come here; absent when the role cannot manage lines. */
  incoming?: { lines: SIPTrunkItem[]; chosen: string[]; dialsOut: boolean; goes: (line: SIPTrunkItem) => string; onChange: (chosen: string[]) => void }
  onChange: (block: FlowBlock) => void
  onRemove: () => void
}) {
  const number = (value: string) => Number(value.replace(/\D/g, '').slice(0, 3))
  const toggle = (list: string[], value: string, on: boolean) => on ? [...list, value] : list.filter(item => item !== value)
  const sound = (key: 'sound' | 'invalidSound', label: string, placeholder: string) => <Field>
    <FieldLabel htmlFor={`block-${key}`}>{label}</FieldLabel>
    <Input id={`block-${key}`} className="font-mono" value={block[key] ?? ''} placeholder={placeholder} onChange={event => onChange({ ...block, [key]: event.target.value.trim() })} />
  </Field>
  const count = (key: 'seconds' | 'digits' | 'tries', label: string) => <Field>
    <FieldLabel htmlFor={`block-${key}`}>{label}</FieldLabel>
    <Input id={`block-${key}`} className="font-mono" inputMode="numeric" value={block[key] || ''} onChange={event => onChange({ ...block, [key]: number(event.target.value) })} />
  </Field>
  const text = (key: 'number' | 'callerId' | 'value', label: string, placeholder: string, help?: string) => <Field>
    <FieldLabel htmlFor={`block-${key}`}>{label}</FieldLabel>
    <Input id={`block-${key}`} className="font-mono" value={block[key] ?? ''} placeholder={placeholder} onChange={event => onChange({ ...block, [key]: event.target.value.trim() })} />
    {help && <FieldDescription>{help}</FieldDescription>}
  </Field>
  const choice = (key: 'operator' | 'line', label: string, options: [string, string][]) => <Field>
    <FieldLabel htmlFor={`block-${key}`}>{label}</FieldLabel>
    <Select value={block[key] ?? ''} onValueChange={value => onChange({ ...block, [key]: value })}>
      <SelectTrigger id={`block-${key}`} className="w-full"><SelectValue placeholder="Choose" /></SelectTrigger>
      <SelectContent>{options.map(([value, title]) => <SelectItem key={value} value={value}>{title}</SelectItem>)}</SelectContent>
    </Select>
  </Field>
  return <div className="space-y-4">
    <div>
      <h2 className="text-base font-semibold">{blockLabels[block.type]}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{help[block.type]}</p>
    </div>
    <FieldGroup className="gap-4">
      {block.type === 'start' && incoming && <FieldSet>
        <FieldLegend variant="label">Outside lines that come here</FieldLegend>
        {incoming.lines.map(line => <Field key={line.id} orientation="horizontal" data-disabled={incoming.dialsOut}>
          <Checkbox id={`line-${line.id}`} disabled={incoming.dialsOut} checked={incoming.chosen.includes(line.id)} onCheckedChange={on => incoming.onChange(toggle(incoming.chosen, line.id, on === true))} />
          <FieldLabel htmlFor={`line-${line.id}`} className="flex-col items-start gap-0 font-normal">
            <span>{line.name}</span>
            <span className="text-xs text-muted-foreground">{incoming.goes(line)}</span>
          </FieldLabel>
        </Field>)}
        <FieldDescription>{incoming.dialsOut ? 'This flow calls outside, so outside callers cannot reach it.' : incoming.lines.length ? 'Takes effect when you save.' : 'Add a line in Outside lines first.'}</FieldDescription>
      </FieldSet>}
      {block.type === 'ring' && <FieldSet>
        <FieldLegend variant="label">Who rings</FieldLegend>
        <div className="max-h-56 space-y-2 overflow-y-auto">
          {extensions.map(item => <Field key={item.id} orientation="horizontal">
            <Checkbox id={`ring-${item.id}`} checked={block.extensions?.includes(item.number)} onCheckedChange={on => onChange({ ...block, extensions: toggle(block.extensions ?? [], item.number, on === true) })} />
            <FieldLabel htmlFor={`ring-${item.id}`} className="font-normal"><span className="font-mono">{item.number}</span> {item.name}</FieldLabel>
          </Field>)}
          {extensions.length === 0 && <p className="text-sm text-muted-foreground">Add an extension first.</p>}
        </div>
      </FieldSet>}
      {(block.type === 'play' || block.type === 'menu' || block.type === 'ask') && <>
        {sound('sound', block.type === 'play' ? 'Sound to play' : 'Prompt to play (optional)', 'custom/ask-last-four')}
        {block.type === 'ask' && sound('invalidSound', 'When the entry is wrong (optional)', 'custom/invalid-digits')}
        <p className="text-sm text-muted-foreground">Sounds are named as on Asterisk, without the file ending. Uploading is not built yet.</p>
      </>}
      {block.type === 'ask' && <Field>
        <FieldLabel htmlFor="block-variable">Save as</FieldLabel>
        <Input id="block-variable" className="font-mono" value={block.variable ?? variableName(block)} maxLength={20} onChange={event => onChange({ ...block, variable: event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })} />
        <FieldDescription>Other blocks use it as {`{${variableName(block)}}`}.</FieldDescription>
      </Field>}
      {block.type === 'ask' && <div className="grid grid-cols-2 gap-3">{count('digits', 'Digits')}{count('tries', 'Tries')}</div>}
      {block.type === 'call' && <>
        {choice('line', 'Line', lines.map(line => [line.id, line.name]))}
        {lines.length === 0 && <p className="text-sm text-muted-foreground">Add a SIP carrier in Outside lines first.</p>}
        {text('number', 'Number to call', '8000')}
        {text('callerId', 'Show this caller ID (optional)', variables.length ? `+34600000{${variables[0]}}` : '+34600000000', variables.length ? `Variables you can use: ${variables.map(name => `{${name}}`).join(', ')}` : 'Add an “Ask for digits” block to put what the caller enters in here.')}
      </>}
      {block.type === 'if' && <>
        <Field>
          <FieldLabel htmlFor="block-check">Look at</FieldLabel>
          <Select value={block.check === 'caller' ? 'caller' : block.variable ? `var:${block.variable}` : ''} onValueChange={value => onChange(value === 'caller' ? { ...block, check: 'caller', variable: '' } : { ...block, check: 'variable', variable: value.slice(4) })}>
            <SelectTrigger id="block-check" className="w-full"><SelectValue placeholder="Choose" /></SelectTrigger>
            <SelectContent>
              {variables.map(name => <SelectItem key={name} value={`var:${name}`}>{`{${name}}`}</SelectItem>)}
              <SelectItem value="caller">The caller’s number</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        {choice('operator', 'And see if it', [['is', 'Is exactly'], ['starts', 'Starts with']])}
        {text('value', 'This', '+351')}
      </>}
      {block.type === 'repeat' && count('tries', 'Times to go again')}
      {(block.type === 'ring' || block.type === 'menu' || block.type === 'ask' || block.type === 'call') && count('seconds', block.type === 'menu' ? 'Wait for a key (seconds)' : block.type === 'ask' ? 'Wait for digits (seconds)' : 'Ring for (seconds)')}
      {block.type === 'hours' && <>
        <div className="grid grid-cols-2 gap-3">
          <Field><FieldLabel htmlFor="block-from">Opens</FieldLabel><Input id="block-from" type="time" value={block.from ?? ''} onChange={event => onChange({ ...block, from: event.target.value })} /></Field>
          <Field><FieldLabel htmlFor="block-to">Closes</FieldLabel><Input id="block-to" type="time" value={block.to ?? ''} onChange={event => onChange({ ...block, to: event.target.value })} /></Field>
        </div>
        <FieldSet>
          <FieldLegend variant="label">Open days</FieldLegend>
          <div className="grid grid-cols-4 gap-2">
            {weekdays.map(day => <Field key={day} orientation="horizontal">
              <Checkbox id={`day-${day}`} checked={block.days?.includes(day)} onCheckedChange={on => onChange({ ...block, days: weekdays.filter(item => toggle(block.days ?? [], day, on === true).includes(item)) })} />
              <FieldLabel htmlFor={`day-${day}`} className="font-normal">{dayNames[day]}</FieldLabel>
            </Field>)}
          </div>
        </FieldSet>
        <Field><FieldLabel htmlFor="block-zone">Time zone</FieldLabel><Input id="block-zone" value={block.timezone ?? ''} placeholder="Europe/Madrid" onChange={event => onChange({ ...block, timezone: event.target.value.trim() })} /></Field>
      </>}
    </FieldGroup>
    {block.type !== 'start' && <Button type="button" variant="ghost" className="text-fault" onClick={onRemove}><Trash2 />Remove block</Button>}
  </div>
}
