import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clockRemaining, clockServerOffset, deviceId, formatClock, nextBatch, periodLabel, readOutbox, saveOutbox, withPending, type LiveState, type OutboxItem } from '../lib/live-scoring.ts'

function memoryStorage() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) }, removeItem: (key: string) => { values.delete(key) } }
}
const player = (rosterId: string, name: string) => ({ rosterId, name, jersey: 1, points: 0, rebounds: 0, assists: 0, steals: 0, blocks: 0, turnovers: 0, fouls: 0 })
const state: LiveState = {
  gameId: 'g', status: 'live', version: 3, stage: 'preliminary', scheduledAt: null, leagueName: 'L', seasonName: 'S', divisionName: 'D', venueName: null, timeZone: null, seasonStatus: 'active',
  format: { periodCount: 4, periodMinutes: 10, overtimeMinutes: 5, bonusFouls: 2 }, period: 2, clock: { remainingMs: 300000, running: false, serverTime: '2026-11-22T00:00:00.000Z' },
  home: { seasonTeamId: 'h', name: 'Home', score: 10, teamFouls: 1, timeouts: 0, inBonus: false, players: [player('h1', 'Ana Cruz')] },
  away: { seasonTeamId: 'a', name: 'Away', score: 8, teamFouls: 0, timeouts: 0, inBonus: false, players: [player('a1', 'Ben Lim')] },
  periodScores: [], finalScore: null, bestPlayer: null, plays: [{ id: 'p1', sequence: 5, kind: 'points', points: 3, seasonTeamId: 'h', rosterId: 'h1', player: 'Ana Cruz', period: 2, clockMs: 310000, voided: false }], scorer: null, live: true,
}
const play = (id: string, kind: 'points' | 'foul' | 'timeout', team: string, rosterId?: string, points?: number): OutboxItem => ({ type: 'play', play: { id, kind, ...(points ? { points } : {}), seasonTeamId: team, ...(rosterId ? { rosterId } : {}), period: 2, clockMs: 290000, recordedAt: '2026-11-22T00:00:01.000Z' } })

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

test('the latest queued clock change wins', () => {
  const view = withPending(state, [{ type: 'clock', running: true, remainingMs: 280000, at: '2026-11-22T00:00:05.000Z' }])
  assert.deepEqual(view.clock, { remainingMs: 280000, running: true, serverTime: '2026-11-22T00:00:05.000Z' })
  assert.equal(clockRemaining(view.clock, 1000, 3500), 277500)
  assert.equal(clockRemaining({ remainingMs: 1000, running: true, serverTime: '' }, 0, 5000), 0)
  assert.equal(clockRemaining(state.clock, 0, 99999), 300000)
})

test('queued shot clock stops at the game clock stop and stays stopped on restart', () => {
  const current = { ...state, shotClock: { fullSeconds: 24, shortSeconds: 14, remainingMs: 20000, running: true, visible: true, serverTime: '2026-11-22T00:00:00.000Z' } }
  const view = withPending(current, [
    { type: 'clock', running: false, remainingMs: 290000, at: '2026-11-22T00:00:03.000Z' },
    { type: 'clock', running: true, remainingMs: 290000, at: '2026-11-22T00:00:04.000Z' },
  ])
  assert.equal(view.shotClock?.remainingMs, 17000)
  assert.equal(view.shotClock?.running, false)
})

test('clock readings use the response receipt time even when the device clock is fast', () => {
  const clock = { remainingMs: 24000, running: true, serverTime: '2026-11-22T00:00:00.000Z' }
  const received = Date.parse(clock.serverTime) + 5000
  const offset = clockServerOffset(clock, received)
  assert.equal(offset, -5000)
  assert.equal(clockRemaining(clock, Date.parse(clock.serverTime) - offset, received + 1000), 23000)
})

test('plays are sent together until an undo or clock change', () => {
  const items: OutboxItem[] = [play('1', 'foul', 'h', 'h1'), play('2', 'foul', 'h', 'h1'), { type: 'void', eventId: '1' }, play('3', 'foul', 'h', 'h1')]
  assert.deepEqual(nextBatch(items)?.items.map((item) => item.type), ['play', 'play'])
  assert.deepEqual(nextBatch(items.slice(2))?.items.map((item) => item.type), ['void'])
  assert.equal(nextBatch([]), null)
  assert.equal(nextBatch(Array.from({ length: 150 }, (_, index) => play(String(index), 'foul', 'h', 'h1')))?.items.length, 100)
})

test('a clock change between plays splits the batch', () => {
  const clock: OutboxItem = { type: 'clock', running: false, remainingMs: 1000, at: '2026-11-22T00:00:02.000Z', epoch: 3 }
  assert.deepEqual(nextBatch([play('1', 'foul', 'h', 'h1'), clock, play('2', 'foul', 'h', 'h1')])?.items.map((item) => item.type), ['play'])
  assert.deepEqual(nextBatch([clock, play('2', 'foul', 'h', 'h1')])?.items, [clock])
})

test('the queues and device ID survive a reload', () => {
  const storage = memoryStorage()
  const items = [play('1', 'foul', 'h', 'h1')]
  saveOutbox('g', items, 'scorer', storage)
  assert.deepEqual(readOutbox('g', 'scorer', storage), items)
  assert.deepEqual(readOutbox('g', 'clock', storage), [])
  saveOutbox('g', [], 'scorer', storage)
  assert.deepEqual(readOutbox('g', 'scorer', storage), [])
  const id = deviceId(storage, () => '11111111-1111-4111-8111-111111111111')
  assert.equal(deviceId(storage, () => 'other'), id)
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
