// An invite the person has not accepted yet. It survives sign-in, which may
// leave the console (Keycloak) and come back.
const storageKey = 'echopbx.pendingInvite'

const storage = () => (typeof sessionStorage === 'undefined' ? undefined : sessionStorage)

export const rememberInvite = (token: string) => storage()?.setItem(storageKey, token)
export const pendingInvite = (): string | null => storage()?.getItem(storageKey) ?? null
export const forgetInvite = () => storage()?.removeItem(storageKey)

/** The token in an `/invite/<token>` path. A mangled escape is kept as typed, to be refused as unknown. */
export function inviteToken(pathname: string): string {
  const raw = pathname.slice('/invite/'.length)
  try { return decodeURIComponent(raw) } catch { return raw }
}

/** The link an administrator sends. The token is shown once, when the invite is created. */
export const inviteLink = (token: string) => `${window.location.origin}/invite/${encodeURIComponent(token)}`
