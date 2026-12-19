import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deviceId, isCurrentScorer, isRepeatTap, legacyOutboxCount, recoverLegacyOutbox, formatClock, nextBatch, periodLabel, readOutbox, saveOutbox, undoQueuedPlay, withPending, type LiveState, type OutboxItem } from '../lib/live-scoring.ts'
import { unmarkedPlayers } from '../lib/period-review.ts'
import { initialTimers } from '../lib/timers.ts'

function memoryStorage() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) }, removeItem: (key: string) => { values.delete(key) } }
}
const player = (rosterId: string, name: string) => ({ rosterId, name, jersey: 1, points: 0, rebounds: 0, assists: 0, steals: 0, blocks: 0, turnovers: 0, fouls: 0 })
const state: LiveState = {
  gameId: 'g', status: 'live', version: 3, stage: 'preliminary', scheduledAt: null, leagueName: 'L', seasonName: 'S', divisionName: 'D', venueName: null, timeZone: null, seasonStatus: 'active',
  format: { periodCount: 4, periodMinutes: 10, overtimeMinutes: 5, bonusFouls: 2 }, period: 2,
  home: { seasonTeamId: 'h', name: 'Home', score: 10, teamFouls: 1, timeouts: 0, inBonus: false, players: [player('h1', 'Ana Cruz')] },
  away: { seasonTeamId: 'a', name: 'Away', score: 8, teamFouls: 0, timeouts: 0, inBonus: false, players: [player('a1', 'Ben Lim')] },
  periodScores: [], finalScore: null, bestPlayer: null, plays: [{ id: 'p1', sequence: 5, kind: 'points', points: 3, seasonTeamId: 'h', rosterId: 'h1', player: 'Ana Cruz', period: 2, clockMs: 310000, voided: false }], scorer: null, live: true,
}
const play = (id: string, kind: 'points' | 'foul' | 'timeout', team: string, rosterId?: string, points?: number): OutboxItem => ({ type: 'play', play: { id, kind, ...(points ? { points } : {}), seasonTeamId: team, ...(rosterId ? { rosterId } : {}), period: 2, clockMs: 290000, recordedAt: '2026-11-22T00:00:01.000Z' } })

test('overtimes share the final regulation foul count through queued plays and undo', () => {
  const overtime = { ...state, period: 4, format: { ...state.format, periodCount: 2 } }
  const view = withPending(overtime, [play('q2', 'foul', 'h', 'h1')])
  assert.equal(view.home.teamFouls, 2)
  assert.equal(view.away.inBonus, true)
  const undone = withPending(view, [{ type: 'void', eventId: 'q2' }])
  assert.equal(undone.home.teamFouls, 1)
  assert.equal(undone.away.inBonus, false)
  assert.equal(withPending({ ...state, period: 3 }, [play('q2', 'foul', 'h', 'h1')]).home.teamFouls, 1)
})

test('the 300 ms guard suppresses only repeated taps on the same statistic', () => {
  const tap = { kind: 'points' as const, period: 1, points: 2, rosterId: 'h1', seasonTeamId: 'h', at: 1000 }
  assert.equal(isRepeatTap(null, tap), false)
  assert.equal(isRepeatTap(tap, { ...tap, at: 1299 }), true)
  assert.equal(isRepeatTap(tap, { ...tap, at: 1300 }), false)
  for (const change of [{ points: 1 }, { kind: 'foul' as const }, { rosterId: 'h2' }, { seasonTeamId: 'a' }, { period: 2 }])
    assert.equal(isRepeatTap(tap, { ...tap, ...change }), false)
})

test('offline undo keeps the appearance and the final reminder omits DNP and played players', () => {
  const last = { ...state, period: 4 }
  const items = [play('one', 'foul', 'h', 'h1'), play('team', 'timeout', 'a')]
  const queue = undoQueuedPlay(undoQueuedPlay(items, 'one'), 'team')
  assert.deepEqual(queue, [{ type: 'participation', rosterId: 'h1', status: 'played' }])
  assert.equal(items[0].type, 'play')
  assert.deepEqual(unmarkedPlayers(state), [])
  assert.deepEqual(unmarkedPlayers({ ...last, away: { ...last.away, score: last.home.score } }), [])
  assert.deepEqual(unmarkedPlayers(withPending(last, queue)).map((group) => group.team), ['Away'])
  assert.deepEqual(unmarkedPlayers(withPending(last, [...queue, { type: 'participation', rosterId: 'a1', status: 'dnp' }])), [])
})

test('queued plays update the score, fouls, bonus and recent plays', () => {
  const view = withPending(state, [play('q1', 'points', 'a', 'a1', 2), play('q2', 'foul', 'h', 'h1'), play('q3', 'timeout', 'a')])
  assert.equal(view.away.score, 10)
  assert.equal(view.away.players[0].points, 2)
  assert.equal(view.home.teamFouls, 2)
  assert.equal(view.home.players[0].fouls, 1)
  assert.equal(view.away.inBonus, true)
  assert.equal(view.away.timeouts, 1)
  assert.deepEqual(view.plays.slice(0, 3).map((item) => [item.id, item.pending]), [['q3', true], ['q2', true], ['q1', true]])
})

test('queued baskets and their undo update the line score', () => {
  const lines = { ...state, periodScores: [{ period: 1, home: 7, away: 8 }, { period: 2, home: 3, away: 0 }] }
  const view = withPending(lines, [play('q1', 'points', 'a', 'a1', 2), { type: 'void', eventId: 'p1' }])
  assert.deepEqual(view.periodScores, [{ period: 1, home: 7, away: 8 }, { period: 2, home: 0, away: 2 }])
})

test('a queued undo reverses a saved play once', () => {
  const view = withPending(state, [{ type: 'void', eventId: 'p1' }, { type: 'void', eventId: 'p1' }])
  assert.equal(view.home.score, 7)
  assert.equal(view.home.players[0].points, -3)
  assert.equal(view.plays[0].voided, true)
})

test('an in-flight play followed by its undo leaves totals unchanged', () => {
  const view = withPending(state, [play('q1', 'points', 'a', 'a1', 2), { type: 'void', eventId: 'q1' }])
  assert.equal(view.away.score, state.away.score)
  assert.equal(view.away.players[0].points, 0)
  assert.equal(view.plays.find((item) => item.id === 'q1')?.voided, true)
})




test('plays are sent together until an undo', () => {
  const items: OutboxItem[] = [play('1', 'foul', 'h', 'h1'), play('2', 'foul', 'h', 'h1'), { type: 'void', eventId: '1' }, play('3', 'foul', 'h', 'h1')]
  assert.deepEqual(nextBatch(items)?.items.map((item) => item.type), ['play', 'play'])
  assert.deepEqual(nextBatch(items.slice(2))?.items.map((item) => item.type), ['void'])
  assert.equal(nextBatch([]), null)
  assert.equal(nextBatch(Array.from({ length: 150 }, (_, index) => play(String(index), 'foul', 'h', 'h1')))?.items.length, 100)
})


test('the queues and device ID survive a reload', () => {
  const storage = memoryStorage()
  const items = [play('1', 'foul', 'h', 'h1')]
  saveOutbox('g', 'alice', items, storage)
  assert.deepEqual(readOutbox('g', 'alice', storage), items)
  saveOutbox('g', 'alice', [], storage)
  assert.deepEqual(readOutbox('g', 'alice', storage), [])
  const id = deviceId(storage, () => '11111111-1111-4111-8111-111111111111')
  assert.equal(deviceId(storage, () => 'other'), id)
})

test('offline scorer requests reserve a timeout without charging or controlling the clock', () => {
  const timing = { ...initialTimers(600000, 60), operatorOffline: false, serverNow: 1000, epoch: 3, revision: 5, operator: null, changedAt: 0 }
  const game = { ...state, timing, scorer: { userId: 'alice', deviceId: 'A', name: 'Alice', claimId: 'claim' } }
  const command = { action: 'requestTimeout' as const, deviceId: 'A', commandId: 'ask', period: 2, epoch: 3, revision: 5, scorerClaimId: 'claim', at: 1001, seasonTeamId: 'h' }
  const ask: OutboxItem = { type: 'timeoutRequest', command }
  const storage = memoryStorage()
  saveOutbox('g', 'alice', [ask, play('basket', 'points', 'a', 'a1', 2)], storage)
  const items = readOutbox('g', 'alice', storage)
  assert.deepEqual(nextBatch(items)?.items, [ask])
  const pending = withPending(game, items)
  assert.deepEqual(pending.linkedTimeout, { id: 'ask', period: 2, side: 'home', status: 'pending' })
  assert.equal(pending.home.timeouts, 0)
  assert.equal(pending.away.score, 10)
  assert.equal(pending.timing, timing)
  assert.equal(withPending({ ...game, period: 3 }, items).linkedTimeout, undefined)
  assert.equal(withPending({ ...game, scorer: { ...game.scorer, claimId: 'new' } }, items).linkedTimeout, undefined)
  const withdraw: OutboxItem = { type: 'timeoutRequest', command: { ...command, action: 'withdrawTimeout', commandId: 'cancel', timeoutId: 'ask' } }
  assert.equal(withPending(game, [ask, withdraw]).linkedTimeout?.status, 'cancelled')
  const accepted = { ...game, linkedTimeout: { ...pending.linkedTimeout!, status: 'active' as const } }
  assert.equal(withPending(accepted, [ask, withdraw]).linkedTimeout?.status, 'active')
})

test('clock and period labels read like a scoreboard', () => {
  assert.equal(formatClock(600000), '10:00')
  assert.equal(formatClock(61001), '1:02')
  assert.equal(formatClock(59999), '59.9')
  assert.equal(formatClock(0), '0.0')
  assert.equal(periodLabel(2, 4), 'Q2')
  assert.equal(periodLabel(1, 2), 'H1')
  assert.equal(periodLabel(5, 4), 'OT')
  assert.equal(periodLabel(6, 4), 'OT2')
})



test('participation survives a zero-stat appearance and undo', () => {
  const participation: OutboxItem = { type: 'participation', rosterId: 'h1', status: 'played' }
  const view = withPending(state, [participation, play('q1', 'foul', 'h', 'h1'), { type: 'void', eventId: 'q1' }])
  assert.equal(view.home.players[0].participation, 'played')
  assert.equal(view.home.players[0].fouls, 0)
  assert.equal(withPending(state, [{ ...participation, status: 'dnp' }]).home.players[0].participation, 'dnp')
  assert.deepEqual(nextBatch([participation, play('q1', 'foul', 'h', 'h1')])?.items, [participation])
})

test('corrections transfer points, player and period exactly once, including old plays', () => {
  const current = { ...state, periodScores: [{ period: 1, home: 7, away: 8 }, { period: 2, home: 3, away: 0 }] }
  const correction: OutboxItem = { type: 'correct', sourceVersion: state.version, commandId: 'c1', eventId: 'p1', expectedRevision: 0, previous: state.plays[0],
    event: { id: 'p1', kind: 'points', points: 2, seasonTeamId: 'a', rosterId: 'a1', period: 1, clockMs: 1000, recordedAt: '' } }
  const result = withPending(current, [correction])
  assert.equal(result.home.score, 7)
  assert.equal(result.away.score, 10)
  assert.equal(result.away.players[0].participation, 'played')
  assert.equal(result.plays[0].revision, 1)
  assert.deepEqual(result.periodScores, [{ period: 1, home: 7, away: 10 }, { period: 2, home: 0, away: 0 }])
  assert.deepEqual(withPending(result, [correction]), result)
  assert.equal(withPending({ ...current, plays: [] }, [correction]).away.score, 10)
  assert.equal(withPending({ ...result, version: 4, plays: [] }, [correction]).away.score, 10)
  const undone = withPending(current, [correction, { type: 'void', eventId: 'p1' }])
  assert.equal(undone.away.score, 8)
  assert.equal(undone.home.score, 7)
})

test('changing a foul into an assist restores eligibility and bonus immediately', () => {
  const current = withPending(state, [play('q1', 'foul', 'h', 'h1')])
  const result = withPending(current, [{ type: 'correct', commandId: 'c1', eventId: 'q1', expectedRevision: 0, previous: current.plays[0],
    event: { id: 'q1', kind: 'assist', seasonTeamId: 'h', rosterId: 'h1', period: 2, clockMs: 1000, recordedAt: '' } }])
  assert.equal(result.home.teamFouls, 1)
  assert.equal(result.away.inBonus, false)
  assert.equal(result.home.players[0].fouls, 0)
  assert.equal(result.home.players[0].assists, 1)
})


test('undoing an older history entry twice subtracts its totals only once', () => {
  const undo: OutboxItem = { type: 'void', eventId: 'p1', previous: state.plays[0], sourceVersion: state.version }
  const result = withPending({ ...state, plays: [] }, [undo, undo])
  assert.equal(result.home.score, 7)
  assert.equal(result.plays[0].voided, true)
})


test('upgrading a mixed offline queue retires clocks without losing statistics', () => {
  const storage = memoryStorage()
  const items = [play('offline', 'points', 'h', 'h1', 2), { type: 'participation', rosterId: 'h1', status: 'played' }, { type: 'void', eventId: 'p1' }]
  storage.setItem('shotclock:live-outbox:g', JSON.stringify([
    { type: 'clock', running: true }, items[0], { type: 'shot-clock', running: true }, ...items.slice(1),
  ]))
  assert.equal(legacyOutboxCount('g', storage), 3)
  assert.deepEqual(readOutbox('g', 'alice', storage), [])
  const claimed = { ...state, scorer: { userId: 'alice', deviceId: 'tablet', name: null } }
  assert.equal(recoverLegacyOutbox('g', 'bob', 'tablet', claimed, storage), null)
  assert.equal(recoverLegacyOutbox('g', 'alice', 'phone', claimed, storage), null)
  assert.equal(recoverLegacyOutbox('g', 'alice', 'tablet', claimed, { ...storage, setItem: () => { throw Error('quota') } }), null)
  assert.equal(legacyOutboxCount('g', storage), 3)
  assert.deepEqual(recoverLegacyOutbox('g', 'alice', 'tablet', claimed, storage), items)
  assert.equal(storage.getItem('shotclock:live-outbox:g'), null)
  assert.deepEqual(readOutbox('g', 'alice', storage), items)
  assert.deepEqual(readOutbox('g', 'bob', storage), [])
})

test('statistics recorded without a venue time remain untimed', () => {
  const item = { type: 'play' as const, play: { id: 'untimed', kind: 'points' as const, points: 2, seasonTeamId: 'h', rosterId: 'h1', period: 2, clockMs: null, recordedAt: '' } }
  const view = withPending(state, [item])
  assert.equal(view.home.score, 12)
  assert.equal(view.plays[0].clockMs, null)
})

test('a shared tablet requires matching game, account and device and keeps every queue distinct', () => {
  const storage = memoryStorage()
  const alice = [play('alice-play', 'points', 'h', 'h1', 2)]
  const bob = [play('bob-play', 'foul', 'a', 'a1')]
  const claimed = { ...state, scorer: { userId: 'alice', deviceId: 'tablet', name: null } }
  assert.equal(isCurrentScorer(claimed, 'g', 'alice', 'tablet'), true)
  assert.equal(isCurrentScorer(claimed, 'g', 'bob', 'tablet'), false)
  assert.equal(isCurrentScorer(claimed, 'other', 'alice', 'tablet'), false)
  assert.equal(isCurrentScorer(claimed, 'g', 'alice', 'other'), false)
  assert.equal(isCurrentScorer({ ...claimed, scorer: { ...claimed.scorer, userId: null } }, 'g', 'alice', 'tablet'), false)
  saveOutbox('g', 'alice', alice, storage)
  assert.deepEqual(readOutbox('g', 'bob', storage), [])
  assert.deepEqual(readOutbox('other', 'alice', storage), [])
  saveOutbox('g', 'bob', bob, storage)
  assert.deepEqual(readOutbox('g', 'bob', storage), bob)
  saveOutbox('g', 'bob', [], storage)
  storage.setItem('shotclock:live-outbox:g', JSON.stringify(bob))
  assert.equal(recoverLegacyOutbox('g', 'alice', 'tablet', claimed, storage), null)
  assert.equal(legacyOutboxCount('g', storage), 1)
  assert.deepEqual(readOutbox('g', 'alice', storage), alice)
})
