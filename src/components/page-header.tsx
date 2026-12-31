/** Page title, one short description and the page's primary action. */
export function PageHeader({ title, description, action, mono = false }: { title: string; description?: React.ReactNode; action?: React.ReactNode; mono?: boolean }) {
  return <div className="flex flex-wrap items-end justify-between gap-4">
    <div className="min-w-0">
      <h1 className={`text-2xl font-semibold tracking-tight break-words ${mono ? 'font-mono' : ''}`}>{title}</h1>
      {description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}
    </div>
    {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
  </div>
}
