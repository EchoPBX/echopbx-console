import { dispositionFor } from '@/lib/desk'
import type { CallOutcome } from '@/lib/softphone'
import { gatewayFetch, tenantHeader } from '@/services/gateway'
import type { CallRecordItem } from '@/types'

/** A call being followed. The tenant is the one it started in, whatever is active when it ends. */
export type CallAttempt = {
  key: string
  extensionId: string
  tenantId: string
  direction: CallRecordItem['direction']
  remoteNumber: string
  startedAt: string
  outcome: CallOutcome
  transferredTo?: string
}

/** Stores a finished call. Resolves true once the gateway has it. */
export async function storeCall(attempt: CallAttempt): Promise<boolean> {
  const disposition = dispositionFor(attempt.direction, attempt.outcome)
  if (!disposition || !/^(anonymous|\+?[0-9*#]{2,32})$/.test(attempt.remoteNumber)) return false
  try {
    const response = await gatewayFetch('/v1/me/calls', {
      method: 'POST',
      // Signing out leaves the page while this is still on its way.
      keepalive: true,
      headers: { 'Content-Type': 'application/json', [tenantHeader]: attempt.tenantId },
      body: JSON.stringify({
        extensionId: attempt.extensionId,
        direction: attempt.direction,
        remoteNumber: attempt.remoteNumber,
        startedAt: attempt.startedAt,
        endedAt: new Date().toISOString(),
        disposition,
      }),
    })
    return response.ok
  } catch {
    return false
  }
}
