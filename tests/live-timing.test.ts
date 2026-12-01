import { test } from 'node:test'
import assert from 'node:assert/strict'
import { connectionStatus, acceptLiveReading, anchorFrom, chooseAnchor, serverTimeAt, timingDiscontinuity } from '../lib/live-timing.ts'
import { clockRemaining, withPending, type LiveState } from '../lib/live-scoring.ts'

test('an empty queue is not proof of a working server connection', () => {
  assert.equal(connectionStatus({ online: true, pending: 0, failed: true, receivedAt: 1000, now: 2000 }).confirmed, false)
  assert.equal(connectionStatus({ online: true, pending: 0, failed: false, receivedAt: 1000, now: 17000 }).confirmed, false)
  assert.equal(connectionStatus({ online: true, pending: 0, failed: false, now: 2000 }).confirmed, false)
  assert.equal(connectionStatus({ online: true, pending: 0, failed: false, receivedAt: 1000, now: 2000 }).confirmed, true)
  assert.equal(connectionStatus({ online: false, pending: 2, failed: false, receivedAt: 1000, now: 2000 }).label, 'Offline · 2 waiting')
})

test('slow polls and mutation responses cannot replace a newer version or reading', () => {
  const newer = { version: 4, clock: { serverTime: '2026-12-02T00:00:02Z' } }
  assert.equal(acceptLiveReading(newer, { version: 3, clock: { serverTime: '2026-12-02T00:00:03Z' } }), newer)
  assert.equal(acceptLiveReading(newer, { version: 4, clock: { serverTime: '2026-12-02T00:00:01Z' } }), newer)
  const next = { version: 5, clock: { serverTime: '2026-12-02T00:00:03Z' } }
  assert.equal(acceptLiveReading(newer, next), next)
})

const reading = (serverMs: number, receivedAt: number, roundTripMs: number) => ({ clock: { serverTime: new Date(serverMs).toISOString() }, timing: { receivedAt, roundTripMs } })

test('device wall-clock jumps never change elapsed countdown time', () => {
  const anchor = anchorFrom(reading(100000, 1000, 20))
  const clock = { remainingMs: 10000, running: true, serverTime: new Date(100000).toISOString() }
  assert.equal(clockRemaining(clock, 100000, serverTimeAt(anchor, 2500)), 8500)
  assert.equal(timingDiscontinuity({ monotonic: 1000, wall: 100000 }, { monotonic: 2500, wall: 999999 }), true)
  assert.equal(serverTimeAt(anchor, 2500), 101500)
})

test('slow responses do not move an established time anchor backwards', () => {
  const anchor = anchorFrom(reading(100000, 1000, 20))
  assert.equal(chooseAnchor(anchor, reading(101000, 5000, 4000)), anchor)
  assert.equal(serverTimeAt(chooseAnchor(anchor, reading(101000, 5000, 4000)), 6000), 105000)
  assert.equal(serverTimeAt(chooseAnchor(anchor, reading(103990, 5000, 10)), 6000), 105000)
})

test('resume calibration waits for a request sent after waking, then accounts for suspended time', () => {
  const anchor = anchorFrom(reading(100000, 1000, 20))
  assert.equal(chooseAnchor(anchor, reading(101000, 6000, 2000), 5000), anchor)
  const awake = chooseAnchor(anchor, reading(160000, 6100, 100), 5000)
  assert.equal(serverTimeAt(awake, 7100), 161000)
  assert.equal(timingDiscontinuity({ monotonic: 1000, wall: 100000 }, { monotonic: 1100, wall: 160000 }), true)
})

test('offline start/stop/restart commands retain their times when replayed after refresh', () => {
  const state = { clock: null, shotClock: null, home: { teamFouls: 0 }, away: { teamFouls: 0 }, plays: [], periodScores: [], format: { bonusFouls: 5 } } as unknown as LiveState
  const queue = JSON.parse(JSON.stringify([
    { type: 'clock', remainingMs: 10000, running: true, at: new Date(100000).toISOString() },
    { type: 'clock', remainingMs: 8000, running: false, at: new Date(102000).toISOString() },
    { type: 'clock', remainingMs: 8000, running: true, at: new Date(105000).toISOString() },
  ]))
  const replayed = withPending(state, queue)
  assert.equal(clockRemaining(replayed.clock, 105000, 108000), 5000)
  assert.equal(clockRemaining(replayed.clock, 105000, 104999), 8000)
})
