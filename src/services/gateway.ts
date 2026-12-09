// Browser calls to the EchoPBX gateway. Credentials stay in the session cookie.
export function gatewayFetch(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(path, {
    cache: 'no-store',
    ...init,
    credentials: 'same-origin',
  })
}
