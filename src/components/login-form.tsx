import { ArrowRightIcon } from "lucide-react"
import { useState, type FormEvent } from "react"
import { useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"

export function LoginForm({ onLoginSuccess }: { onLoginSuccess: () => void }) {
  const navigate = useNavigate()
  const [error, setError] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(""); setSubmitting(true)
    const form = new FormData(event.currentTarget)
    try {
      const response = await fetch('/v1/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ email: form.get('email'), password: form.get('password') }) })
      if (!response.ok) throw new Error(response.status === 401 ? 'Email or password is incorrect.' : 'Sign-in is unavailable. Try again shortly.')
      onLoginSuccess()
      navigate('/', { replace: true })
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to sign in.') }
    finally { setSubmitting(false) }
  }
  return (
    <div className="flex flex-col gap-7">
      <form onSubmit={submit}>
        <FieldGroup className="gap-5">
          <Field>
            <FieldLabel htmlFor="login-email">Email</FieldLabel>
            <Input id="login-email" name="email" type="email" autoComplete="username" placeholder="you@company.com" required />
          </Field>
          <Field>
            <div className="flex items-center justify-between gap-3">
              <FieldLabel htmlFor="login-password">Password</FieldLabel>
              <a className="text-xs font-medium text-connected hover:underline" href="#forgot-password">Forgot password?</a>
            </div>
            <Input id="login-password" name="password" type="password" autoComplete="current-password" placeholder="Enter your password" required />
          </Field>
          <Field>
            <Button type="submit" disabled={submitting} className="w-full gap-2">
              {submitting ? 'Signing in…' : 'Sign in'} <ArrowRightIcon className="size-4" />
            </Button>
            {error && <FieldDescription role="alert" className="text-center text-fault">{error}</FieldDescription>}
          </Field>
        </FieldGroup>
      </form>
      <p className="text-center text-xs text-muted-foreground">Need an account? Contact your EchoPBX administrator.</p>
    </div>
  )
}
