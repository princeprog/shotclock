import { test } from 'node:test'
import assert from 'node:assert/strict'
import { connectionStatus, acceptLiveReading } from '../lib/live-timing.ts'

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
