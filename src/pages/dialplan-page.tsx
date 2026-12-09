import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { gatewayFetch } from '@/services/gateway'
import type { DialplanRule } from '@/types'

export function DialplanPage() {
  const [rules, setRules] = useState<DialplanRule[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const load = async () => {
    setLoading(true); setError('')
    try {
      const response = await gatewayFetch('/v1/dialplan', { credentials: 'same-origin', cache: 'no-store' })
      if (!response.ok) throw new Error(response.status === 503 ? 'Asterisk Realtime is not configured or available yet.' : 'You need an administrator account to view the dialplan.')
      setRules(await response.json() as DialplanRule[])
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load the dialplan.') }
    finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])
  return <section className="py-8">
    <p className="text-sm font-medium text-connected">Configuration</p>
    <div className="mt-2 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-3xl font-semibold tracking-tight">Dialplan</h1><p className="mt-2 max-w-2xl text-sm text-muted-foreground">EchoPBX-managed call routes from Asterisk Realtime. Other contexts and dialplan rules are not shown here.</p></div><Button variant="outline" onClick={() => void load()} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</Button></div>
    {error && <p role="alert" className="mt-5 rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}
    <Card className="mt-7 shadow-none"><CardHeader><CardTitle className="text-base">Internal call routes</CardTitle><CardDescription>{rules.length} rule{rules.length === 1 ? '' : 's'} in EchoPBX-managed contexts.</CardDescription></CardHeader><CardContent>
      {loading ? <p className="py-5 text-sm text-muted-foreground">Loading Asterisk Realtime rules…</p> : rules.length ? <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead><tr className="border-b text-xs text-muted-foreground"><th className="pb-3 font-medium">Context</th><th className="pb-3 font-medium">Number</th><th className="pb-3 font-medium">Priority</th><th className="pb-3 font-medium">Action</th><th className="pb-3 font-medium">Target</th></tr></thead><tbody className="divide-y divide-border">{rules.map(rule => <tr key={rule.id}><td className="py-3 font-mono text-xs">{rule.context}</td><td className="py-3 font-mono">{rule.extension}</td><td className="py-3 tabular-nums">{rule.priority}</td><td className="py-3">{rule.app}</td><td className="py-3 font-mono text-xs">{rule.appData}</td></tr>)}</tbody></table></div> : !error && <p className="py-6 text-sm text-muted-foreground">No EchoPBX call routes yet. Provision an internal extension to create its Realtime route.</p>}
    </CardContent></Card>
  </section>
}
