import { test } from 'node:test'
import assert from 'node:assert/strict'
import { handleGameClockShortcut, parseClockSeconds, parseGameClock, nudgeClock, bothClockStart } from '../lib/clock-controls.ts'

const space = (overrides: Partial<KeyboardEvent> = {}) => ({
  code: 'Space', repeat: false, defaultPrevented: false, isComposing: false,
  altKey: false, ctrlKey: false, metaKey: false, shiftKey: false,
  composedPath: () => [], preventDefault: () => {}, ...overrides,
}) as KeyboardEvent

test('a single unmodified Space press controls the game clock', () => {
  let toggles = 0
  handleGameClockShortcut(space(), () => toggles++)
  assert.equal(toggles, 1)
  handleGameClockShortcut(space({ code: 'Enter' }), () => toggles++)
  assert.equal(toggles, 1)
})

test('holding Space or using a browser/assistive shortcut never toggles the clock', () => {
  for (const flag of ['repeat', 'defaultPrevented', 'isComposing', 'altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
    handleGameClockShortcut(space({ [flag]: true }), () => assert.fail(flag))
  }
})

test('holding the Space shortcut consumes repeat events without scrolling or toggling', () => {
  let consumed = false
  handleGameClockShortcut(space({ repeat: true, preventDefault: () => { consumed = true } }), () => assert.fail('Repeated toggle'))
  assert.equal(consumed, true)
})

test('corrections accept tenths without rounding to a whole second', () => {
  assert.equal(parseGameClock('1', '23.4', 600000), 83400)
  assert.equal(parseClockSeconds('14.1', 120000), 14100)
  assert.equal(parseGameClock('0', '0', 600000), 0)
  assert.equal(parseGameClock('10', '0.0', 600000), 600000)
})

test('corrections reject empty, negative, non-finite and overly precise values', () => {
  for (const value of ['', ' ', '-1', 'NaN', 'Infinity', '1e1', '14.12', '121']) {
    assert.equal(parseClockSeconds(value, 120000), null, value)
  }
  assert.equal(parseGameClock('1.5', '0', 600000), null)
  assert.equal(parseGameClock('0', '60', 600000), null)
  assert.equal(parseGameClock('10', '0.1', 600000), null)
  assert.equal(parseGameClock('', '0', 600000), null)
})

test('quick corrections carry across minutes and clamp at zero and the period limit', () => {
  assert.equal(nudgeClock(59900, 100, 600000), 60000)
  assert.equal(nudgeClock(60000, -100, 600000), 59900)
  assert.equal(nudgeClock(500, -1000, 600000), 0)
  assert.equal(nudgeClock(599900, 1000, 600000), 600000)
})

test('combined start queues the game before the shot clock using one timestamp and epoch', () => {
  const at = '2026-12-02T00:00:00.000Z'
  const commands = bothClockStart({ remainingMs: 83400, running: false }, { remainingMs: 14100, running: false, visible: false }, at, 7)
  assert.equal(commands.length, 2)
  assert.deepEqual(commands[0], { type: 'clock', remainingMs: 83400, running: true, at, epoch: 7 })
  assert.equal(commands[1].type, 'shot-clock')
  assert.equal(commands[1].remainingMs, 14100)
  assert.equal(commands[1].running, true)
  assert.equal(commands[1].at, at)
  assert.equal(commands[1].epoch, 7)
  if (commands[1].type === 'shot-clock') {
    assert.equal(commands[1].visible, false)
    assert.match(commands[1].commandId, /^[0-9a-f-]{36}$/)
  }
})

test('combined start cannot restart running, expired or absent clocks', () => {
  const game = { remainingMs: 10000, running: false }
  const shot = { remainingMs: 5000, running: false, visible: true }
  const start = (g = game, s: typeof shot | null = shot) => bothClockStart(g, s, '2026-12-02T00:00:00.000Z', 1)
  assert.deepEqual(start({ ...game, running: true }), [])
  assert.deepEqual(start({ ...game, remainingMs: 0 }), [])
  assert.deepEqual(start(game, { ...shot, running: true }), [])
  assert.deepEqual(start(game, { ...shot, remainingMs: 0 }), [])
  assert.deepEqual(start(game, null), [])
})
