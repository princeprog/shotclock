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

export function acceptLiveReading<T extends { version: number; clock: { serverTime: string } | null }>(previous: T | undefined, fresh: T): T {
  if (previous && (fresh.version < previous.version || (fresh.version === previous.version &&
    Date.parse(fresh.clock?.serverTime ?? '') < Date.parse(previous.clock?.serverTime ?? '')))) return previous
  return fresh
}
