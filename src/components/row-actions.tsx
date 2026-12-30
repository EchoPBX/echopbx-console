import { Link } from 'react-router'
import { EllipsisVerticalIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

export type RowAction = { label: string; to?: string; onSelect?: () => void; destructive?: boolean; disabled?: boolean; hint?: string }

export function RowActions({ label, actions }: { label: string; actions: RowAction[] }) {
  // Not modal: several actions open a dialog, which must own focus on its own.
  return <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Actions for ${label}`}><EllipsisVerticalIcon /></Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-auto min-w-48 max-w-72">
      {actions.map(action => action.to
        ? <DropdownMenuItem key={action.label} asChild><Link to={action.to}>{action.label}</Link></DropdownMenuItem>
        : <DropdownMenuItem key={action.label} variant={action.destructive ? 'destructive' : 'default'} disabled={action.disabled} onSelect={action.onSelect}>
          <span>{action.label}{action.hint && <span className="block text-xs font-normal">{action.hint}</span>}</span>
        </DropdownMenuItem>)}
    </DropdownMenuContent>
  </DropdownMenu>
}
