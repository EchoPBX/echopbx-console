import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { canPause, knownMyQueues, myQueueChange, myQueueNote, problemText, type MyQueue, type MyQueueAction } from '@/lib/queues'
import { gatewayFetch } from '@/services/gateway'

/**
 * The signed-in person's queues on the call desk. It works whether or not this browser has a phone,
 * so desk and external SIP phones can join too. Rows are re-read every 10 seconds because calls and
 * pauses made on other screens change them.
 */
export function MyQueuesPanel() {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const query = useQuery({
    queryKey: ['myQueues'],
    refetchInterval: 10_000,
    queryFn: async () => {
      const response = await gatewayFetch('/v1/me/queues')
      if (!response.ok) throw new Error(problemText(await response.text(), 'Could not load your queues.'))
      return response.json() as Promise<MyQueue[]>
    },
  })
  // After a failed fetch the last good rows are not shown: they may no longer be true.
  const rows = knownMyQueues(query)

  const change = async (row: MyQueue, action: MyQueueAction) => {
    // Only from rows that are known to be current; the buttons are disabled otherwise.
    if (query.isError || busy !== '') return
    const request = myQueueChange(row, action)
    setBusy(`${row.queueId}/${row.extensionId}`)
    setError('')
    try {
      const response = await gatewayFetch(request.path, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request.body),
      })
      if (!response.ok) throw new Error(problemText(await response.text(), 'Could not change your queue.'))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not change your queue.')
    } finally {
      // Rows stay disabled until the refetch lands, so a stale row cannot be acted on.
      await queryClient.invalidateQueries({ queryKey: ['myQueues'] })
      setBusy('')
    }
  }

  if (query.isPending) return null
  if (query.isError) {
    // The last good list was empty: nothing to hide, so the panel stays hidden as it was.
    if (query.data?.length === 0) return null
    return <Card className="shadow-none">
      <CardHeader><CardTitle className="text-base">My queues</CardTitle></CardHeader>
      <CardContent className="space-y-1">
        <p role="alert" className="text-sm text-fault">{query.error.message}</p>
        <p className="text-sm text-muted-foreground">Your queue state is not shown until it loads.</p>
      </CardContent>
    </Card>
  }
  if (rows.length === 0) return null

  return <Card className="shadow-none">
    <CardHeader>
      <CardTitle className="text-base">My queues</CardTitle>
      <CardDescription>Join and pause the queues your extensions are allowed in, from any phone.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-3">
      {error && <p role="alert" className="rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{error}</p>}
      <ul aria-label="My queues" className="divide-y divide-border">
        {rows.map(row => {
          const key = `${row.queueId}/${row.extensionId}`
          const note = myQueueNote(row)
          return <li key={key} className="flex flex-wrap items-center gap-x-6 gap-y-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{row.name}</p>
              <p className="font-mono text-xs text-muted-foreground">Extension {row.extension}</p>
              {note && <p className="mt-1 text-sm text-signal-amber">{note}</p>}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Switch aria-label={`Join ${row.name} as ${row.extension}`} checked={row.joined} disabled={busy !== ''}
                onCheckedChange={checked => void change(row, checked ? 'join' : 'leave')} />
              Joined
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Switch aria-label={`Pause ${row.name} for ${row.extension}`} checked={row.joined && row.paused} disabled={busy !== '' || !canPause(row)}
                onCheckedChange={checked => void change(row, checked ? 'pause' : 'resume')} />
              Paused
            </label>
          </li>
        })}
      </ul>
    </CardContent>
  </Card>
}
