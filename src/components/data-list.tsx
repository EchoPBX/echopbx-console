import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '@/components/ui/item'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useMediaQuery } from '@/hooks/use-media-query'

export type Column<T> = { header: string; cell: (row: T) => React.ReactNode; className?: string }

/**
 * One table on wide screens, one Item row per record on narrow ones, so no
 * value or action ever sits in a sideways scroll.
 */
export function DataList<T>({ label, rows, rowKey, columns, title, details, actions }: {
  label: string
  rows: T[]
  rowKey: (row: T) => string
  columns: Column<T>[]
  title: (row: T) => React.ReactNode
  details: (row: T) => React.ReactNode
  actions?: (row: T) => React.ReactNode
}) {
  const wide = useMediaQuery('(min-width: 1024px)')
  if (!wide) return <ItemGroup aria-label={label} className="gap-0 divide-y divide-border">
    {rows.map(row => <Item key={rowKey(row)} role="listitem" className="flex-nowrap rounded-none border-0 px-0 py-3">
      <ItemContent className="min-w-0">
        <ItemTitle className="line-clamp-none w-full max-w-full flex-wrap gap-x-2 [overflow-wrap:anywhere]">{title(row)}</ItemTitle>
        <ItemDescription className="line-clamp-none flex flex-wrap items-center gap-x-2 gap-y-1">{details(row)}</ItemDescription>
      </ItemContent>
      {actions && <ItemActions>{actions(row)}</ItemActions>}
    </Item>)}
  </ItemGroup>
  return <Table aria-label={label}>
    <TableHeader><TableRow>
      {columns.map(column => <TableHead key={column.header} className={column.className}>{column.header}</TableHead>)}
      {actions && <TableHead className="w-px text-right"><span className="sr-only">Actions</span></TableHead>}
    </TableRow></TableHeader>
    <TableBody>{rows.map(row => <TableRow key={rowKey(row)}>
      {columns.map(column => <TableCell key={column.header} className={column.className}>{column.cell(row)}</TableCell>)}
      {actions && <TableCell className="text-right">{actions(row)}</TableCell>}
    </TableRow>)}</TableBody>
  </Table>
}
