import type { OutboxItem } from './live-scoring'

// A response may arrive after stale commands were removed or new commands appended.
export function withoutSentItems(current: OutboxItem[], sent: OutboxItem[]) {
  return current.filter((item) => !sent.includes(item))
}

// Access failures are neither transient retries nor rejected plays to discard.
export function liveAccessDenied(error: unknown) {
  return !!error && typeof error === 'object' && 'status' in error && [401, 403, 404].includes(Number(error.status))
}

export function retryableLiveError(error: unknown) {
  const status = error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0
  return error instanceof TypeError || (error instanceof Error &&
    (['AbortError', 'TimeoutError'].includes(error.name) || /unavailable|too many/i.test(error.message))) ||
    status === 408 || status === 429 || status >= 500
}
