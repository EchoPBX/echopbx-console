import { LoginForm } from "@/components/login-form"
import { useEffect, useState } from "react"

// The sign-in provider's display name is set per deployment; it is not hard-coded here.
const providerName = import.meta.env.VITE_IDENTITY_PROVIDER_NAME?.trim() || 'single sign-on'

export function LoginPage({ onLoginSuccess }: { onLoginSuccess: () => Promise<void> }) {
  const [provider, setProvider] = useState<'loading'|'keycloak'|'local'|'unavailable'>('loading')
  const loginFailed = new URLSearchParams(window.location.search).get('login') === 'failed'
  useEffect(() => {
    let active = true
    fetch('/v1/auth/provider', { credentials: 'same-origin', cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('Sign-in is unavailable')
        const body = await response.json() as { provider?: string }
        if (active) setProvider(body.provider === 'keycloak' ? 'keycloak' : body.provider === 'local' ? 'local' : 'unavailable')
      })
      .catch(() => { if (active) setProvider('unavailable') })
    return () => { active = false }
  }, [])
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-background p-6 md:p-10">
      <div className="w-full max-w-sm rounded-2xl border border-border/80 bg-card p-7 shadow-sm sm:p-9">
        <div className="mb-7 flex flex-col items-center gap-3 text-center">
          <img src="/brand/echopbx-mark.svg" alt="EchoPBX" className="size-14" />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
            <p className="mt-2 text-sm text-muted-foreground">Sign in to your phone system.</p>
          </div>
        </div>
        {loginFailed && <p role="alert" className="mb-4 rounded-lg border border-fault/30 bg-fault/5 p-3 text-center text-sm text-fault">Sign-in failed. Check your account access or contact your administrator.</p>}
        {provider === 'keycloak' ? <a href="/v1/auth/login" className="flex h-11 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90">Continue with {providerName}</a>
          : provider === 'local' ? <LoginForm onLoginSuccess={onLoginSuccess} />
            : <p role="status" className="rounded-lg border border-border p-3 text-center text-sm text-muted-foreground">{provider === 'loading' ? 'Checking sign-in…' : 'Sign-in is not configured. Contact your administrator.'}</p>}
      </div>
      <p className="text-xs text-muted-foreground">Secure sign-in</p>
    </main>
  )
}
