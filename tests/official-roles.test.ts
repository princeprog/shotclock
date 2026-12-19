import test from 'node:test'
import assert from 'node:assert/strict'
import { gameAction, officialRoles, roleLabel, type LeagueRole } from '../lib/official-roles.ts'

test('organization admins have a scorekeeping label without becoming an assignable game official role', () => {
  const role: LeagueRole = 'admin'
  assert.equal(roleLabel[role], 'Admin')
  assert.deepEqual(officialRoles, ['scorekeeper', 'statistician', 'timekeeper'])
})

test('console access follows the current league and timing mode', () => {
  const time = { score: false, clock: true, displays: true, reopen: false }
  const stats = { score: true, clock: false, displays: false, reopen: false }
  assert.equal(gameAction(time, false), 'waiting')
  assert.equal(gameAction(time, true, 'stats'), 'untimed')
  assert.equal(gameAction(time, true, 'game'), 'clock')
  assert.equal(gameAction(time, true, 'both'), 'clock')
  assert.equal(gameAction(stats, true, 'both'), 'score')
  assert.equal(gameAction({ ...time, score: true }, false), 'score')
})
