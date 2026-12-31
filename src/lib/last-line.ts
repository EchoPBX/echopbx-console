// The line a person last registered in a tenant, registered again after a reload.
const storageKey = (tenantId: string, userId: string) => `echopbx.line:${tenantId}:${userId}`
const storage = () => (typeof localStorage === 'undefined' ? undefined : localStorage)

export const lastLine = (tenantId: string, userId: string) => storage()?.getItem(storageKey(tenantId, userId)) ?? null
export const rememberLine = (tenantId: string, userId: string, extensionId: string) => storage()?.setItem(storageKey(tenantId, userId), extensionId)
export const forgetLine = (tenantId: string, userId: string) => storage()?.removeItem(storageKey(tenantId, userId))
