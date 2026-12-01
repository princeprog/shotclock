import type { QueryClient } from '@tanstack/react-query'
import { checkSession } from '@/lib/client-session'
import { applyLeagueMutation } from '@/lib/league-cache'

export class LeagueRequestError extends Error {
  constructor(message: string, public status: number) { super(message); this.name = 'LeagueRequestError' }
}

export async function leagueRequest<T>(path: string, client: QueryClient, method = 'GET', body?: unknown, options?: { signal?: AbortSignal; onResponse?: () => void }): Promise<T> {
  const send = () => fetch(`/api/league/${path}`, {
    method, cache: 'no-store', signal: options?.signal,
    headers: method === 'GET' ? undefined : { 'Content-Type': 'application/json', 'X-Requested-With': 'Shotclock' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  let response = await send()
  if (response.status === 401) {
    if (!navigator.locks) { window.location.assign('/login'); throw new Error('Please sign in again.') }
    const restored = await navigator.locks.request('shotclock-refresh', async () => {
      const status = await checkSession(client)
      if (status === 200) return true
      if (status !== 401) throw new Error('The service is unavailable. Please try again.')
      const refresh = await fetch('/api/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Shotclock' }, body: '{}' })
      if (refresh.status === 401) return false
      if (!refresh.ok) throw new Error('The service is unavailable. Please try again.')
      return true
    })
    if (!restored) { window.location.assign('/login'); throw new Error('Please sign in again.') }
    response = await send()
  }
  const data: unknown = await response.json().catch(() => ({}))
  if (!response.ok) throw new LeagueRequestError(typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string' ? data.error : 'Unable to complete your request.', response.status)
  options?.onResponse?.()
  if (method !== 'GET') await applyLeagueMutation(client, path, method, body, data)
  return data as T
}
