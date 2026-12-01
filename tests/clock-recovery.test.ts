import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readClockRecovery, saveClockRecovery, staleClockItems, withoutSentItems, retryableLiveError } from '../lib/clock-recovery.ts'
import type { LiveState, OutboxItem } from '../lib/live-scoring.ts'

const clock: OutboxItem = { type: 'clock', remainingMs: 10000, running: true, at: '2026-12-02T00:00:00Z', epoch: 2 }
const play: OutboxItem = { type: 'void', eventId: 'play-1' }
const state = { status: 'live', table: { mode: 'split', clockEpoch: 3, clockOperator: { deviceId: 'new' } } } as LiveState

test('takeover filters stale clock commands even when the old device cannot send, preserving plays', () => {
  assert.deepEqual(staleClockItems([clock, play], state, 'old'), [clock])
  assert.deepEqual(staleClockItems([clock, play], state, 'new'), [clock])
  assert.deepEqual(staleClockItems([{ ...clock, epoch: 3 }, play], state, 'new'), [])
})

test('a late success cannot remove new commands appended after a takeover', () => {
  const newClock = { ...clock, epoch: 3 }
  assert.deepEqual(withoutSentItems([play, newClock], [clock]), [play, newClock])
  assert.deepEqual(withoutSentItems([clock, play, newClock], [clock]), [play, newClock])
})

test('a rejected-clock notice survives reload and is cleared only explicitly', () => {
  const data = new Map<string, string>()
  const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value) }, removeItem: (key: string) => { data.delete(key) } }
  saveClockRecovery('g', 'clock', { message: 'Check the clocks' }, storage)
  assert.deepEqual(readClockRecovery('g', 'clock', storage), { message: 'Check the clocks' })
  assert.equal(readClockRecovery('g', 'scorer', storage), null)
  saveClockRecovery('g', 'clock', null, storage)
  assert.equal(readClockRecovery('g', 'clock', storage), null)
})

test('network errors, timeouts, rate limits and server failures preserve queued commands for retry', () => {
  for (const error of [new TypeError('Failed to fetch'), new DOMException('Timed out', 'AbortError'), { status: 503 }, { status: 429 }, { status: 408 }]) assert.equal(retryableLiveError(error), true)
  for (const error of [{ status: 400 }, { status: 409 }, { status: 403 }]) assert.equal(retryableLiveError(error), false)
})
