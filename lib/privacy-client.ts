import type { QueryClient } from '@tanstack/react-query'
import { withSession } from '@/lib/client-session'

export async function privacyRequest<T>(
  client: QueryClient,
  path: string,
  userId: string,
  input?: object,
): Promise<T> {
  const result = await withSession(client, () =>
    fetch('/api/privacy/' + path, {
      method: input ? 'POST' : 'GET',
      cache: 'no-store',
      headers: input
        ? { 'Content-Type': 'application/json', 'X-Requested-With': 'Shotclock', 'X-Shotclock-User': userId }
        : undefined,
      body: input ? JSON.stringify(input) : undefined,
    }),
  )
  const data = await result.json()
  if (!result.ok) throw new Error(data.error || 'Unable to process this request.')
  return data as T
}
