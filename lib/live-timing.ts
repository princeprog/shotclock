export const LIVE_STALE_MS = 15000

export function connectionStatus({ online, pending, failed, receivedAt, now }: {
  online: boolean; pending: number; failed: boolean; receivedAt?: number; now: number
}) {
  const age = receivedAt === undefined ? null : Math.max(0, now - receivedAt)
  const reachable = online && !failed && age !== null && age < LIVE_STALE_MS
  return {
    confirmed: reachable && pending === 0,
    label: !online ? `Offline · ${pending} waiting` : !reachable ? 'Connection interrupted' : pending ? `Saving ${pending} changes` : 'Server confirmed',
    lastSync: age === null ? 'Not yet synced' : age < 1000 ? 'Last synced just now' : `Last synced ${Math.floor(age / 1000)}s ago`,
  }
}

// A late poll must not overwrite a newer saved statistic.
export function acceptLiveReading<T extends { version: number }>(previous: T | undefined, fresh: T): T {
  if (previous && fresh.version < previous.version) return previous
  return fresh
}
