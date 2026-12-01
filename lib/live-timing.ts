export const LIVE_STALE_MS = 15000

export type ClockAnchor = { serverMs: number; monotonicMs: number; roundTripMs: number }
type TimedReading = { clock: { serverTime: string } | null; timing?: { receivedAt: number; roundTripMs: number } }

export function anchorFrom(reading: TimedReading | undefined): ClockAnchor | null {
  if (!reading?.clock || !reading.timing) return null
  return { serverMs: Date.parse(reading.clock.serverTime), monotonicMs: reading.timing.receivedAt, roundTripMs: reading.timing.roundTripMs }
}

export function chooseAnchor(current: ClockAnchor | null, reading: TimedReading | undefined, resumedAt: number | null = null) {
  const fresh = anchorFrom(reading)
  if (!fresh || !Number.isFinite(fresh.serverMs)) return current
  // Do not calibrate from a response that was already in flight when the device woke.
  if (resumedAt !== null) return fresh.monotonicMs - fresh.roundTripMs >= resumedAt ? fresh : current
  // Favor the least delayed sample instead of moving the countdown with every slow poll.
  if (!current) return fresh
  return fresh.roundTripMs < current.roundTripMs
    ? { ...fresh, serverMs: Math.max(fresh.serverMs, serverTimeAt(current, fresh.monotonicMs)) }
    : current
}

export function serverTimeAt(anchor: ClockAnchor | null, monotonicNow: number) {
  return anchor ? anchor.serverMs + Math.max(0, monotonicNow - anchor.monotonicMs) : 0
}

export function timingDiscontinuity(previous: { monotonic: number; wall: number }, current: { monotonic: number; wall: number }) {
  const elapsed = current.monotonic - previous.monotonic
  return elapsed > 2000 || Math.abs(current.wall - previous.wall - elapsed) > 2000
}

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
