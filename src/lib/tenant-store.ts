// The active tenant lives in sessionStorage, not in the URL, so each browser tab keeps its own.
const storageKey = 'echopbx.tenant'
const switchTimeoutMs = 2000

type Listener = () => void
type BeforeChange = () => Promise<unknown> | unknown

const storage = () => (typeof sessionStorage === 'undefined' ? undefined : sessionStorage)
let activeTenant: string | null = storage()?.getItem(storageKey) ?? null
const listeners = new Set<Listener>()
const beforeChange = new Set<BeforeChange>()

export const getActiveTenant = () => activeTenant

export function subscribeActiveTenant(listener: Listener) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Work that must finish while the old tenant is still active, such as unregistering softphones. */
export function onBeforeTenantChange(task: BeforeChange) {
  beforeChange.add(task)
  return () => { beforeChange.delete(task) }
}

/** For sign-out: the next page starts with no tenant, and nothing on this one re-renders. */
export const forgetStoredTenant = () => storage()?.removeItem(storageKey)

export async function changeTenant(id: string | null): Promise<void> {
  if (id === activeTenant) return
  // A slow SIP unregister must not hold the switch hostage.
  let timer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    Promise.allSettled([...beforeChange].map(async task => task())),
    new Promise(resolve => { timer = setTimeout(resolve, switchTimeoutMs) }),
  ])
  clearTimeout(timer)
  activeTenant = id
  if (id) storage()?.setItem(storageKey, id)
  else storage()?.removeItem(storageKey)
  listeners.forEach(listener => listener())
}
