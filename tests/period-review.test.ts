import { test } from 'node:test'
import assert from 'node:assert/strict'
import { periodTransition, playersWithoutPlays, tickedPlayers } from '../lib/period-review.ts'
import type { LivePlayer, LiveState } from '../lib/live-scoring.ts'

test('regulation advances even when a team leads', () => {
  assert.deepEqual(periodTransition(1, 4, 20, 18), { action: 'period', current: 'Quarter 1', next: 'Quarter 2', button: 'End quarter 1', confirm: 'Start quarter 2' })
})
test('final regulation distinguishes a winner from overtime', () => {
  assert.equal(periodTransition(4, 4, 80, 78).action, 'finish')
  assert.equal(periodTransition(4, 4, 80, 80).next, 'Overtime 1')
  assert.equal(periodTransition(5, 4, 90, 90).next, 'Overtime 2')
  assert.equal(periodTransition(5, 4, 92, 90).action, 'finish')
})
test('halves and custom formats are labelled accurately', () => {
  assert.equal(periodTransition(1, 2, 0, 0).current, 'Half 1')
  assert.equal(periodTransition(2, 3, 0, 0).next, 'Period 3')
})

const player = (rosterId: string, changes: Partial<LivePlayer> = {}): LivePlayer =>
  ({ rosterId, name: rosterId, jersey: 1, points: 0, rebounds: 0, assists: 0, steals: 0, blocks: 0, turnovers: 0, fouls: 0, ...changes })

test('the finish checklist asks only about players without a play and keeps earlier answers', () => {
  const view = {
    home: { name: 'Home', players: [player('scorer', { points: 2, participation: 'played' }), player('sub', { participation: 'played' }), player('bench', { participation: 'dnp' })] },
    away: { name: 'Away', players: [player('fouler', { fouls: 1 }), player('new')] },
  } as unknown as LiveState
  assert.deepEqual(playersWithoutPlays(view).map(({ team, players }) => [team, players.map((p) => p.rosterId)]), [['Home', ['sub', 'bench']], ['Away', ['new']]])
  assert.deepEqual(tickedPlayers(view, {}), ['sub'])
  assert.deepEqual(tickedPlayers(view, { sub: false, new: true, scorer: true }), ['new'])
  assert.deepEqual(playersWithoutPlays({ ...view, away: { ...view.away, players: [player('fouler', { fouls: 1 })] } }).map((group) => group.side), ['home'])
})
