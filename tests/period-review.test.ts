import { test } from 'node:test'
import assert from 'node:assert/strict'
import { periodTransition } from '../lib/period-review.ts'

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
