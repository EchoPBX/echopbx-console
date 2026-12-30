/**
 * The Asterisk endpoint an extension registers as. Tenant 1 keeps the short
 * form; other tenants are numbered into the name so their endpoints never clash.
 */
export function asteriskEndpoint(extensionNumber: string, tenantNumber: number): string {
  if (tenantNumber === 1) return `echopbx_${extensionNumber}`
  return `echopbx_t${String(tenantNumber).padStart(3, '0')}_${extensionNumber}`
}
