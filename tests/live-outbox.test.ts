import { test } from 'node:test'
import assert from 'node:assert/strict'
import { acceptLiveReading } from '../lib/live-timing.ts'
import { liveAccessDenied, retryableLiveError, settleSentPlays, withoutSentItems } from '../lib/live-outbox.ts'

test('a rejected play drops only itself and the queued changes that depend on it', () => {
  const play = (id: string) => ({ type: 'play' as const, play: { id, kind: 'rebound' as const, seasonTeamId: 'team', rosterId: 'player', period: 1, clockMs: null, recordedAt: '2026-12-17T00:00:00.000Z' } })
  const [kept, refused] = [play('kept'), play('refused')]
  const undoRefused = { type: 'void' as const, eventId: 'refused' }
  const undoKept = { type: 'void' as const, eventId: 'kept' }
  const later = play('later')
  assert.deepEqual(settleSentPlays([kept, refused, undoRefused, undoKept, later], [kept, refused], new Set(['refused'])), [undoKept, later])
})
test('late polls cannot overwrite newer saved statistics', () => {
  const saved = { version: 5, score: 12 }
  assert.equal(acceptLiveReading(saved, { version: 4, score: 10 }), saved)
  assert.equal(acceptLiveReading(saved, { version: 6, score: 14 }).score, 14)
})
test('acknowledging sent changes preserves newly queued statistics', () => {
  const sent = { type: 'void' as const, eventId: 'one' }
  const next = { type: 'void' as const, eventId: 'two' }
  assert.deepEqual(withoutSentItems([sent, next], [sent]), [next])
})
test('network and server failures retry; rejected statistics do not', () => {
  assert.equal(retryableLiveError(new TypeError('Failed to fetch')), true)
  assert.equal(retryableLiveError({ status: 503 }), true)
  assert.equal(retryableLiveError({ status: 429 }), true)
  assert.equal(retryableLiveError({ status: 400 }), false)
})

test('revocation and suspension must pause the queue before retry or discard logic', () => {
  for (const status of [401, 403, 404]) assert.equal(liveAccessDenied({ status }), true)
  for (const error of [{ status: 400 }, { status: 409 }, { status: 429 }, new TypeError('Failed to fetch')]) {
    assert.equal(liveAccessDenied(error), false)
  }
})
