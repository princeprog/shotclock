import type { QueryClient } from '@tanstack/react-query'
import { loginUrl } from './organization-navigation.ts'
import { RateLimitError } from './rate-limit.ts'

export function loginForCurrentPage() {
  const { pathname, search, hash } = window.location
  return loginUrl(pathname + search + hash)
}

export function checkSession(client: QueryClient, fetcher: typeof fetch = fetch): Promise<number> {
  return client.fetchQuery({
    queryKey: ['auth', 'session-status'],
    queryFn: async () => {
      const response = await fetcher('/api/auth/me', { cache: 'no-store' })
      if (response.status === 429) throw new RateLimitError(response)
      return response.status
    },
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
}


type Locks = Pick<LockManager, 'request'>
const authHeaders = { 'Content-Type': 'application/json', 'X-Requested-With': 'Shotclock' }

// Restores an expired access session from the refresh cookie, once at a time across tabs.
export async function refreshSession(client: QueryClient, fetcher: typeof fetch = fetch, locks: Locks | null = typeof navigator === 'undefined' ? null : navigator.locks ?? null): Promise<'restored' | 'signed-out' | 'unavailable'> {
  if (!locks) return 'signed-out'
  return await locks.request('shotclock-refresh', async () => {
    const status = await checkSession(client, fetcher)
    if (status === 200) return 'restored'
    if (status !== 401) return 'unavailable'
    const response = await fetcher('/api/auth/refresh', { method: 'POST', headers: authHeaders, body: '{}' })
    if (response.status === 429) throw new RateLimitError(response)
    return response.ok ? 'restored' : response.status === 401 ? 'signed-out' : 'unavailable'
  })
}

// Active access checks must outlive cached league data and refresh on a restored tab.
export function recheckAccess(client: QueryClient) {
  return client.refetchQueries({
    type: 'active',
    predicate: ({ queryKey: [root, path] }) =>
      (root === 'privacy' && path === 'acceptance') ||
      (root === 'league' && typeof path === 'string' &&
        (path === 'organizations' || path === 'organizations?archived=true' || path === 'scorekeeping/games' || /^games\/[^/]+\/live$/.test(path))),
  }, { cancelRefetch: false })
}

export async function withSession(client: QueryClient, send: () => Promise<Response>) {
  let response = await send()
  if (response.status !== 401) return response
  const result = await refreshSession(client)
  if (result === 'unavailable') throw new Error('The service is unavailable. Please try again.')
  if (result === 'restored') {
    void recheckAccess(client)
    response = await send()
  }
  if (response.status === 401) {
    client.clear()
    window.location.replace(loginForCurrentPage())
  }
  return response
}
