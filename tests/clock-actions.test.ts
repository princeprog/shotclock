import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appendClockAction } from '../lib/clock-actions.ts'
import { withPending, type LiveState, type OutboxItem } from '../lib/live-scoring.ts'

const at = (ms = 0) => new Date(1796169600000 + ms).toISOString()
function state(): LiveState {
  const team = (name: string) => ({ seasonTeamId: name, name, score: 0, teamFouls: 0, timeouts: 0, inBonus: false, players: [] })
  return { gameId: 'test', status: 'live', version: 1, stage: 'preliminary', scheduledAt: null,
    leagueName: 'Test', seasonName: 'Test', divisionName: 'Test', venueName: null, timeZone: null, seasonStatus: 'active',
    period: 1, finalScore: null, bestPlayer: null, live: true,
    clock: { remainingMs: 600000, running: false, serverTime: at() },
    shotClock: { remainingMs: 14000, running: false, serverTime: at(), visible: false, fullSeconds: 24, shortSeconds: 14 },
    table: { mode: 'solo', clockEpoch: 7, clockOperator: null, scorerConnected: true }, scorer: { deviceId: 'owner', name: null },
    home: team('Home'), away: team('Away'), plays: [], periodScores: [],
    format: { bonusFouls: 5, periodCount: 4, periodMinutes: 10, overtimeMinutes: 5 },
  }
}

test('primary start starts both clocks in order at the same instant, without resetting or showing the shot clock', () => {
  const queue = appendClockAction(state(), [], 'owner', { type: 'game-start' }, at())
  assert.equal(queue.length, 2)
  assert.deepEqual(queue[0], { type: 'clock', remainingMs: 600000, running: true, at: at(), epoch: 7 })
  assert.ok(queue[1].type === 'shot-clock')
  assert.equal(queue[1].remainingMs, 14000)
  assert.equal(queue[1].visible, false)
  assert.equal(queue[1].at, at())
  assert.equal(queue[1].epoch, 7)
})

test('rapid start/pause/resume uses the current queue and exact action time, including offline replay', () => {
  const saved = state()
  let queue: OutboxItem[] = []
  for (const ms of [0, 1325, 2000]) queue = appendClockAction(saved, queue, 'owner', { type: 'game-toggle' }, at(ms))
  assert.equal(queue.length, 5)
  const view = withPending(saved, JSON.parse(JSON.stringify(queue)))
  assert.equal(view.clock?.remainingMs, 598675)
  assert.equal(view.shotClock?.remainingMs, 12675)
  assert.equal(view.clock?.running, true)
  assert.equal(view.shotClock?.running, true)
  assert.equal(appendClockAction(saved, queue, 'owner', { type: 'game-start' }, at(2001)), queue)
})

test('zero shot clock requires reset or explicit game-only start, while games without a shot clock start normally', () => {
  const saved = state(); saved.shotClock!.remainingMs = 0
  assert.deepEqual(appendClockAction(saved, [], 'owner', { type: 'game-start' }, at()), [])
  assert.equal(appendClockAction(saved, [], 'owner', { type: 'game-only' }, at()).length, 1)
  saved.shotClock = null
  assert.equal(appendClockAction(saved, [], 'owner', { type: 'game-start' }, at()).length, 1)
})

test('shot-only pause leaves game running, resets preserve a deliberate pause, and shot start requires a running game', () => {
  const saved = state()
  assert.deepEqual(appendClockAction(saved, [], 'owner', { type: 'shot-toggle' }, at()), [])
  let queue = appendClockAction(saved, [], 'owner', { type: 'game-start' }, at())
  queue = appendClockAction(saved, queue, 'owner', { type: 'shot-toggle' }, at(500))
  queue = appendClockAction(saved, queue, 'owner', { type: 'shot-reset', preset: 'full' }, at(700))
  const view = withPending(saved, queue)
  assert.equal(view.clock?.running, true)
  assert.equal(view.shotClock?.running, false)
  assert.equal(view.shotClock?.remainingMs, 24000)
})

test('resetting an expired running shot clock resumes possession without stopping the game; stopped-game resets stay stopped', () => {
  const saved = state()
  let queue = appendClockAction(saved, [], 'owner', { type: 'game-start' }, at())
  queue = appendClockAction(saved, queue, 'owner', { type: 'shot-reset', preset: 'short' }, at(15000))
  assert.equal(withPending(saved, queue).shotClock?.running, true)
  queue = appendClockAction(saved, queue, 'owner', { type: 'game-pause' }, at(16000))
  queue = appendClockAction(saved, queue, 'owner', { type: 'shot-reset', preset: 'full' }, at(17000))
  assert.equal(withPending(saved, queue).shotClock?.running, false)
})

test('reset after expiry behaves the same after a server poll marks the shot clock stopped', () => {
  const saved = state()
  saved.clock!.running = true
  saved.shotClock!.remainingMs = 0
  saved.shotClock!.running = false
  const queue = appendClockAction(saved, [], 'owner', { type: 'shot-reset', preset: 'full' }, at(15000))
  assert.equal(withPending(saved, queue).shotClock?.running, true)
})

test('expired periods, completed games and non-holders cannot start clocks; split operator owns both', () => {
  const saved = state()
  assert.deepEqual(appendClockAction(saved, [], 'visitor', { type: 'game-start' }, at()), [])
  saved.table!.mode = 'split'; saved.table!.clockOperator = { deviceId: 'operator', name: null, connected: true }
  assert.deepEqual(appendClockAction(saved, [], 'owner', { type: 'game-start' }, at()), [])
  assert.equal(appendClockAction(saved, [], 'operator', { type: 'game-start' }, at()).length, 2)
  saved.clock!.remainingMs = 0
  assert.deepEqual(appendClockAction(saved, [], 'operator', { type: 'game-only' }, at()), [])
  saved.status = 'completed'
  assert.deepEqual(appendClockAction(saved, [], 'operator', { type: 'shot-reset', preset: 'full' }, at()), [])
})

test('visibility changes preserve precise running time; corrections require a stopped clock', () => {
  const saved = state()
  let queue = appendClockAction(saved, [], 'owner', { type: 'game-start' }, at())
  assert.equal(appendClockAction(saved, queue, 'owner', { type: 'game-set', remainingMs: 10000 }, at(500)), queue)
  assert.equal(appendClockAction(saved, queue, 'owner', { type: 'shot-set', remainingMs: 5000 }, at(500)), queue)
  queue = appendClockAction(saved, queue, 'owner', { type: 'shot-visibility' }, at(500))
  const shot = withPending(saved, queue).shotClock!
  assert.equal(shot.remainingMs, 13500)
  assert.equal(shot.running, true)
  assert.equal(shot.visible, true)
})
