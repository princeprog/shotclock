import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isGameClockShortcut, parseClockSeconds, parseGameClock, nudgeClock } from '../lib/clock-controls.ts'

const space = (overrides: Partial<KeyboardEvent> = {}) => ({
  code: 'Space', repeat: false, defaultPrevented: false, isComposing: false,
  altKey: false, ctrlKey: false, metaKey: false, shiftKey: false,
  composedPath: () => [], ...overrides,
}) as KeyboardEvent

test('a single unmodified Space press controls the game clock', () => {
  assert.equal(isGameClockShortcut(space()), true)
  assert.equal(isGameClockShortcut(space({ code: 'Enter' })), false)
})

test('holding Space or using a browser/assistive shortcut never toggles the clock', () => {
  for (const flag of ['repeat', 'defaultPrevented', 'isComposing', 'altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
    assert.equal(isGameClockShortcut(space({ [flag]: true })), false, flag)
  }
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
