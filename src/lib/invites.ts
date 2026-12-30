// An invite the person has not accepted yet. It survives sign-in, which may
// leave the console (Keycloak) and come back.
const storageKey = 'echopbx.pendingInvite'

const storage = () => (typeof sessionStorage === 'undefined' ? undefined : sessionStorage)

export const rememberInvite = (token: string) => storage()?.setItem(storageKey, token)
export const pendingInvite = (): string | null => storage()?.getItem(storageKey) ?? null
export const forgetInvite = () => storage()?.removeItem(storageKey)

/** The link an administrator sends. The token is shown once, when the invite is created. */
export const inviteLink = (token: string) => `${window.location.origin}/invite/${encodeURIComponent(token)}`
