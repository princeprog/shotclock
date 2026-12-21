import type { QueryClient } from '@tanstack/react-query'
import { withSession } from '@/lib/client-session'

export class SupportRequestError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export async function supportRequest<T>(client: QueryClient, path: string, userId: string, input?: object): Promise<T> {
  const result = await withSession(client, () =>
    fetch('/api/support/' + path, {
      method: input ? 'POST' : 'GET',
      cache: 'no-store',
      headers: input
        ? { 'Content-Type': 'application/json', 'X-Requested-With': 'Shotclock', 'X-Shotclock-User': userId }
        : undefined,
      body: input ? JSON.stringify(input) : undefined,
    }),
  )
  const data = await result.json().catch(() => ({}))
  if (!result.ok) throw new SupportRequestError(data.error || 'Support is unavailable. Try again later.', result.status)
  return data as T
}
