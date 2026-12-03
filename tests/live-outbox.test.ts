import { test } from 'node:test'
import assert from 'node:assert/strict'
import { acceptLiveReading } from '../lib/live-timing.ts'
import { retryableLiveError, withoutSentItems } from '../lib/live-outbox.ts'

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
