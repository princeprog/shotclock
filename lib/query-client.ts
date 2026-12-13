import { QueryClient } from '@tanstack/react-query'

export function makeQueryClient() {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } })
  client.setQueryDefaults(['league'], { staleTime: Infinity, gcTime: Infinity })
  // Access lists must be checked on mount, reconnect and visibility changes.
  client.setQueryDefaults(['league', 'organizations'], { staleTime: 0 })
  client.setQueryDefaults(['league', 'scorekeeping/games'], { staleTime: 0 })
  client.setQueryDefaults(['league', 'organizations?archived=true'], { staleTime: 0 })
  return client
}
