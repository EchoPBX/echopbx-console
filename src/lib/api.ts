import { tenantHeader, gatewayFetch } from '@/services/gateway'

export class ApiError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

type CallOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  /** Sent as the tenant header. Without it the active tenant is used. */
  tenantId?: string
  /** Shown when the gateway gives no readable reason. */
  failure: string
}

// The gateway answers errors as plain text; that text is a reason a person can act on.
async function reason(response: Response, fallback: string): Promise<string> {
  const text = (await response.text().catch(() => '')).trim()
  return text && text.length <= 300 && !text.startsWith('<') ? text : fallback
}

/** One gateway call. Throws ApiError with the gateway's reason when the answer is not 2xx. */
export async function apiCall(path: string, options: CallOptions): Promise<Response> {
  const headers = new Headers()
  if (options.body !== undefined) headers.set('Content-Type', 'application/json')
  if (options.tenantId) headers.set(tenantHeader, options.tenantId)
  const response = await gatewayFetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  if (!response.ok) throw new ApiError(await reason(response, options.failure), response.status)
  return response
}

export async function apiJSON<T>(path: string, options: CallOptions): Promise<T> {
  const response = await apiCall(path, options)
  return response.json() as Promise<T>
}
