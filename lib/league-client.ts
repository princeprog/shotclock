import type { QueryClient } from '@tanstack/react-query'
import { withSession } from '@/lib/client-session'
import { clearOrganizationSelection, type Organization } from '@/lib/organization-selection'
import { liveAccessDenied } from '@/lib/live-outbox'
import { applyLeagueMutation } from '@/lib/league-cache'
import { rateLimitMessage, retryAfterSeconds } from '@/lib/rate-limit'

export class LeagueRequestError extends Error {
  constructor(message: string, public status: number, public code?: string, public retryAfterSeconds?: number) { super(message); this.name = 'LeagueRequestError' }
}

export async function leagueRequest<T>(path: string, client: QueryClient, method = 'GET', body?: unknown, options?: { signal?: AbortSignal; onResponse?: () => void }): Promise<T> {
  const send = () => fetch(`/api/league/${path}`, {
    method, cache: 'no-store', signal: options?.signal,
    headers: method === 'GET' ? undefined : { 'Content-Type': 'application/json', 'X-Requested-With': 'Shotclock' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const response = await withSession(client, send)
  if (response.status === 429) {
    const seconds = retryAfterSeconds(response)
    throw new LeagueRequestError(rateLimitMessage(seconds), response.status, 'RATE_LIMITED', seconds)
  }
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new LeagueRequestError(typeof data?.error === 'string' ? data.error : 'Unable to complete your request.', response.status, data?.code)
    const live = !path.endsWith('/reopen') && /^games\/[^/]+\/live(?:\/|$)/.test(path)
    if (response.status !== 401 && live && liveAccessDenied(error)) {
      // Drop snapshots and history, never the durable outbox. A new page must verify access.
      client.clear()
      window.location.replace('/scorekeeping?access=changed')
    } else if (response.status === 403 && error.code === 'ORGANIZATION_SUSPENDED' && path !== 'organizations' && path !== 'scorekeeping/games') {
      clearOrganizationSelection()
      client.clear()
      window.location.replace('/organizations')
    } else if (response.status === 404 && path !== 'organizations') {
      // Transferred organizations can look like any other missing resource.
      void client.invalidateQueries({ queryKey: ['league', 'organizations'] })
    }
    throw error
  }
  if (path === 'organizations' && method === 'GET') {
    const previous = client.getQueryData<Organization[]>(['league', path])
    const active = new Map((data as Organization[]).filter((item) => item.suspended_at == null).map((item) => [item.id, item.role]))
    if (previous?.some((item) => item.suspended_at == null && (!active.has(item.id) || active.get(item.id) !== item.role))) {
      client.removeQueries({ type: 'inactive', predicate: ({ queryKey }) => queryKey[0] !== 'auth' })
    }
  }
  if (path === 'scorekeeping/games' && method === 'GET') {
    // The game list is limited. Compare league memberships to detect revoked assignments.
    const previous = client.getQueryData<{ leagues: { id: string; role: string }[] }>(['league', path])
    const allowed = new Map((data.leagues as { id: string; role: string }[]).map((league) => [league.id, league.role]))
    if (previous?.leagues.some((league) => !allowed.has(league.id) || allowed.get(league.id) !== league.role)) {
      client.removeQueries({ type: 'inactive', queryKey: ['league'], predicate: ({ queryKey }) => /^games\/[^/]+\/live/.test(String(queryKey[1])) })
    }
  }
  options?.onResponse?.()
  if (method !== 'GET') await applyLeagueMutation(client, path, method, body, data)
  return data as T
}
