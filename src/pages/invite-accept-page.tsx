import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldGroup, FieldLabel, FieldDescription } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { apiCall, ApiError } from '@/lib/api'
import { forgetInvite, inviteToken, rememberInvite } from '@/lib/invites'
import { landingPath, sessionQuery, sessionKey, useSession } from '@/lib/session'
import { gatewayFetch } from '@/services/gateway'

type InviteDetails = {
  email: string
  tenants: { name: string; role: string }[]
  accountExists: boolean
  localSignup: boolean
}

const invalidInvite = 'This invite link is not valid. It may have been used, or it has expired.'
const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const passwordBytes = (value: string) => new TextEncoder().encode(value).length

/**
 * Accepting an invite. It is reached without a session. Signing in leaves the
 * console, so the token is kept in sessionStorage and the page is shown again.
 */
export function InviteAcceptPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const token = inviteToken(location.pathname)
  const { me, isPending: sessionPending } = useSession()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')

  const invite = useQuery({
    queryKey: ['invite', token],
    retry: false,
    queryFn: async (): Promise<InviteDetails> => {
      const response = await gatewayFetch(`/v1/invite/${encodeURIComponent(token)}`)
      if (response.status === 404) {
        forgetInvite()
        throw new Error(invalidInvite)
      }
      if (!response.ok) throw new Error('Could not load this invite. Try again shortly.')
      return response.json() as Promise<InviteDetails>
    },
  })

  // Once accepted, the account's memberships changed: load them, then go to its landing page.
  const finish = async () => {
    forgetInvite()
    await queryClient.invalidateQueries({ queryKey: sessionKey })
    const next = await queryClient.fetchQuery({ ...sessionQuery, staleTime: 0 })
    navigate(next ? landingPath(next) : '/login', { replace: true })
  }

  // 404: the invite was used, revoked or expired. Nothing left to return to.
  const refusal = (failure: unknown, fallback: string) => {
    if (failure instanceof ApiError && failure.status === 404) {
      forgetInvite()
      return invalidInvite
    }
    return failure instanceof Error ? failure.message : fallback
  }

  // A remembered invite brings a signed-in account back here, so leaving must forget it.
  const leave = () => {
    forgetInvite()
    navigate(me ? '/' : '/login')
  }

  const accept = async () => {
    setBusy(true)
    setError('')
    try {
      await apiCall(`/v1/invite/${encodeURIComponent(token)}/accept`, { method: 'POST', failure: 'Could not accept this invite.' })
      await finish()
    } catch (failure) {
      setError(refusal(failure, 'Could not accept this invite.'))
    } finally {
      setBusy(false)
    }
  }

  const createAccount = async (event: FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    const size = passwordBytes(password)
    if (!trimmed) { setError('Enter your name.'); return }
    if (size < 12 || size > 72) { setError('Use a password between 12 and 72 bytes long.'); return }
    setBusy(true)
    setError('')
    try {
      await apiCall(`/v1/invite/${encodeURIComponent(token)}/accept`, { method: 'POST', body: { name: trimmed, password }, failure: 'Could not create your account.' })
      setPassword('')
      await finish()
    } catch (failure) {
      setError(refusal(failure, 'Could not create your account.'))
    } finally {
      setBusy(false)
    }
  }

  const signIn = () => {
    rememberInvite(token)
    navigate('/login')
  }

  const signOutFirst = () => {
    rememberInvite(token)
    window.location.assign('/v1/auth/logout')
  }

  let body: React.ReactNode
  if (invite.isPending || sessionPending) {
    body = <div role="status" aria-label="Loading invite" className="space-y-4"><Skeleton className="h-6 w-48" /><Skeleton className="h-24 w-full" /></div>
  } else if (invite.error) {
    body = <div className="space-y-4">
      <p role="alert" className="rounded-lg border border-fault/30 bg-fault/5 p-3 text-sm text-fault">{invite.error.message}</p>
      <Button variant="outline" className="w-full" onClick={leave}>{me ? 'Back to EchoPBX' : 'Go to sign-in'}</Button>
    </div>
  } else {
    const details = invite.data
    body = <div className="space-y-6">
      <div>
        <p className="text-sm text-muted-foreground">Invite for</p>
        <p className="font-medium">{details.email}</p>
      </div>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {details.tenants.map(tenant => <li key={tenant.name} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
          <span className="truncate">{tenant.name}</span><Badge variant="secondary" className="capitalize">{tenant.role}</Badge>
        </li>)}
      </ul>

      {me && sameEmail(me.email, details.email) && <Button className="w-full" disabled={busy} onClick={() => void accept()}>{busy ? 'Accepting…' : 'Accept invite'}</Button>}

      {me && !sameEmail(me.email, details.email) && <div className="space-y-3">
        <p role="alert" className="text-sm text-fault">You are signed in as {me.email}. This invite is for {details.email}.</p>
        <Button variant="outline" className="w-full" onClick={signOutFirst}>Sign out and sign in as {details.email}</Button>
      </div>}

      {!me && details.localSignup && <form className="space-y-5" onSubmit={event => void createAccount(event)}>
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor="invite-name">Your name</FieldLabel>
            <Input id="invite-name" autoComplete="name" required maxLength={100} value={name} onChange={event => setName(event.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="invite-password">Choose a password</FieldLabel>
            <Input id="invite-password" type="password" autoComplete="new-password" required value={password} onChange={event => setPassword(event.target.value)} />
            <FieldDescription>12 to 72 bytes. Your email is {details.email}.</FieldDescription>
          </Field>
        </FieldGroup>
        <Button type="submit" className="w-full" disabled={busy || !name.trim() || !password}>{busy ? 'Creating account…' : 'Create account and accept'}</Button>
        <p className="text-center text-xs text-muted-foreground">Already have an account? <button type="button" className="font-medium text-connected hover:underline pointer-coarse:min-h-11" onClick={signIn}>Sign in instead</button></p>
      </form>}

      {!me && !details.localSignup && <div className="space-y-3">
        <Button className="w-full" onClick={signIn}>Sign in to accept</Button>
        <p className="text-center text-xs text-muted-foreground">Sign in with {details.email}. The invite is added once you accept it.</p>
      </div>}

      {error && <p role="alert" className="text-sm text-fault">{error}</p>}
      {me && <Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={leave}>Not now</Button>}
    </div>
  }

  return <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-background p-6 md:p-10">
    <Card className="w-full max-w-md shadow-sm">
      <CardHeader>
        <img src="/brand/echopbx-mark.svg" alt="EchoPBX" className="mb-2 size-9" />
        <CardTitle className="text-2xl tracking-tight">You are invited</CardTitle>
        <CardDescription>Accept to join the tenants below.</CardDescription>
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  </main>
}
