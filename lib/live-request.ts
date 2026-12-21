import type { QueryClient } from '@tanstack/react-query'
import { leagueRequest } from '@/lib/league-client'
import type { LiveView } from '@/lib/live-scoring'
import { acceptLiveReading } from '@/lib/live-timing'

// Client-only receipt metadata travels with the cached snapshot, including mutation responses.
export async function liveRequest(path: string, client: QueryClient, userId: string, method = 'GET', body?: unknown): Promise<LiveView> {
  const sentAt = performance.now()
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 10000)
  try {
    let receivedAt = sentAt
    let receivedWallAt = Date.now()
    const result = await leagueRequest<LiveView>(path, client, method, body, { signal: controller.signal, onResponse: () => { receivedAt = performance.now(); receivedWallAt = Date.now() } })
    const fresh = { ...result, receipt: { receivedAt, roundTripMs: receivedAt - sentAt, receivedWallAt } }
    const root = path.match(/^games\/[^/]+\/live/)?.[0] ?? path
    return acceptLiveReading(client.getQueryData<LiveView>(['league', root, userId]), fresh)
  } finally {
    clearTimeout(timeout)
  }
}
