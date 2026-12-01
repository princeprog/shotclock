import type { LiveState, OutboxItem, OutboxRole } from './live-scoring'

export type ClockRecovery = { message: string }
type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const recoveryKey = (gameId: string, role: OutboxRole) => `shotclock:clock-recovery:${role}:${gameId}`

export function readClockRecovery(gameId: string, role: OutboxRole, storage: StorageLike): ClockRecovery | null {
  try {
    const value = JSON.parse(storage.getItem(recoveryKey(gameId, role)) ?? 'null')
    return value && typeof value.message === 'string' ? { message: value.message } : null
  } catch { return null }
}

export function saveClockRecovery(gameId: string, role: OutboxRole, value: ClockRecovery | null, storage: StorageLike) {
  try {
    if (value) storage.setItem(recoveryKey(gameId, role), JSON.stringify(value))
    else storage.removeItem(recoveryKey(gameId, role))
  } catch { /* The notice remains in memory if browser storage is unavailable. */ }
}

export function staleClockItems(items: OutboxItem[], state: LiveState | undefined, device: string) {
  if (!state?.table) return []
  const holder = state.table.mode === 'split' ? state.table.clockOperator?.deviceId : state.scorer?.deviceId
  return items.filter((item) => (item.type === 'clock' || item.type === 'shot-clock') &&
    (state.status !== 'live' || holder !== device || item.epoch !== state.table?.clockEpoch))
}

// A response may arrive after stale commands were removed or new commands appended.
export function withoutSentItems(current: OutboxItem[], sent: OutboxItem[]) {
  return current.filter((item) => !sent.includes(item))
}

export function retryableLiveError(error: unknown) {
  const status = error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0
  return error instanceof TypeError || (error instanceof Error &&
    (['AbortError', 'TimeoutError'].includes(error.name) || /unavailable|too many/i.test(error.message))) ||
    status === 408 || status === 429 || status >= 500
}
