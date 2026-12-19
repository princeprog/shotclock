import { test } from 'node:test'
import assert from 'node:assert/strict'
import { workspaceEntry } from '../lib/session-freshness.ts'

const first = { id: 'a', suspended_at: null }
const second = { id: 'b', suspended_at: null }
const suspended = { id: 'c', suspended_at: '2026-12-01' }

test('a valid selection survives idle periods, reloads and newly opened tabs', () => {
  for (const [selected, stored] of [['b', ''], ['', 'b'], ['b', 'a']]) {
    assert.deepEqual(workspaceEntry([first, second], selected, stored), { kind: 'keep', organization: second })
  }
})

test('a tab with no preference enters the sole active organization in place', () => {
  assert.deepEqual(workspaceEntry([suspended, first], '', ''), { kind: 'select', organization: first })
  assert.equal(workspaceEntry([first, second], '', '').kind, 'choose')
  assert.equal(workspaceEntry([suspended], '', '').kind, 'choose')
  assert.equal(workspaceEntry([], '', '').kind, 'choose')
})

test('revocation and suspension never silently switch an active workspace to another organization', () => {
  assert.equal(workspaceEntry([first], 'b', 'a').kind, 'revoked')
  assert.equal(workspaceEntry([first, suspended], '', 'c').kind, 'revoked')
})
