import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isGameClockShortcut } from '../lib/clock-controls.ts'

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
