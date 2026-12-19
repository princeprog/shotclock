import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ScoreSheet } from '../lib/phase6.ts'
import { scoresheetPages, runningColumns, winningSide } from '../lib/game-scoresheet.ts'

const players = (n: number, prefix = 'Player') => Array.from({ length: n }, (_, i) => ({
  name: `${prefix} ${i + 1}`, jersey: i, participation: 'played', stats: null,
}))
const game: ScoreSheet = {
  league: 'Example', season: 'Winter', division: 'Open', stage: 'final',
  timeZone: 'Asia/Manila', generatedAt: '2026-12-01T16:00:00Z', scheduledAt: null, venue: null,
  type: 'pregame', audience: 'internal', liveScored: false, forfeit: null,
  home: { name: 'Home', score: null, players: players(14) },
  away: { name: 'Away', score: null, players: players(10) },
  periodCount: 4, periodMinutes: 10, overtimeMinutes: 5, bonusFouls: 5, periodScores: [], bestPlayer: null,
}

test('a standard game fits on two sheets with overtime space and no repeated running totals', () => {
  const pages = scoresheetPages(game, false)
  assert.deepEqual(pages.map(p => p.kind), ['roster', 'running'])
  assert.equal(pages[1].kind, 'running')
  assert.deepEqual(pages[1].periods, [1, 2, 3, 4, 5, 6])
  const running = scoresheetPages({ ...game, periodCount: 8 }, true).filter(p => p.kind === 'running')
  assert.deepEqual(running.flatMap(p => p.periods), Array.from({ length: 18 }, (_, i) => i + 1))
  assert.deepEqual(running.flatMap(p => runningColumns(p.extra).flat()), Array.from({ length: 288 }, (_, i) => i + 1))
})

test('a shared pregame packet cannot expose roster names, numbers or squad sizes', () => {
  const pages = scoresheetPages({ ...game, audience: 'shareable', home: { ...game.home, players: players(52) } }, false)
  assert.equal(pages.length, 2)
  assert.equal(pages[0].kind, 'roster')
  assert.deepEqual(pages[0].home, [])
  assert.deepEqual(pages[0].away, [])
})

test('continuations retain every player in order including wide names', () => {
  for (const type of ['pregame', 'final'] as const) {
    const home = { ...game.home, players: players(45, 'W'.repeat(150)) }
    const pages = scoresheetPages({ ...game, type, home, liveScored: true }, false).filter(p => p.kind !== 'running')
    assert.ok(pages.length > 3)
    assert.deepEqual(pages.flatMap(p => p.home), home.players)
    assert.deepEqual(pages.flatMap(p => p.away), game.away.players)
  }
})

test('period totals across many overtimes are kept once, including zero points', () => {
  const periodScores = Array.from({ length: 26 }, (_, i) => ({ period: i + 1, home: 0, away: 1 }))
  const pages = scoresheetPages({ ...game, type: 'final', liveScored: true, periodScores }, true)
  assert.deepEqual(pages.flatMap(p => p.kind === 'result' ? p.periods : []), periodScores)
})

test('manual and forfeited games use the outcome only, even if stale stats exist', () => {
  for (const forfeit of [null, 'home'] as const) {
    const result: ScoreSheet = {
      ...game, type: 'final', forfeit, liveScored: !!forfeit,
      home: { ...game.home, score: 0 }, away: { ...game.away, score: 20 },
      periodScores: [{ period: 1, home: 0, away: 0 }], bestPlayer: 'Hidden',
    }
    assert.deepEqual(scoresheetPages(result, true), [{ kind: 'result', home: [], away: [], periods: [] }])
    assert.equal(winningSide(result), 'away')
  }
  assert.equal(winningSide(game), null)
})
