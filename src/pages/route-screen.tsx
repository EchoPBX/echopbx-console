import { Link } from 'react-router'

export function RouteScreen({ path }: { path: string }) {
  const pages: Record<string, { title: string; description: string; action: string }> = {
    '/history': { title: 'Call history', description: 'Call history will appear here when call control is connected.', action: 'View recent calls' },
    '/dialplan': { title: 'Dialplan', description: 'View and manage Asterisk Realtime dialplan rules from EchoPBX.', action: 'Dialplan entries will appear after Asterisk Realtime is configured.' },
    '/settings': { title: 'System settings', description: 'Configure integrations and telephony settings.', action: 'Settings are not available yet' },
  }
  const page = pages[path] ?? { title: 'Not found', description: 'This screen is not available.', action: 'Return to call desk' }
  return <section className="py-10"><p className="text-sm font-medium text-connected">EchoPBX workspace</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">{page.title}</h1><p className="mt-3 max-w-xl text-sm text-muted-foreground">{page.description}</p><p className="mt-8 rounded-xl border border-border bg-card p-5 text-sm">{page.action}</p><Link className="mt-6 inline-block text-sm font-medium text-connected hover:underline" to="/">← Back to call desk</Link></section>
}
