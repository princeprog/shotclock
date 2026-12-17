import { test } from 'node:test'
import assert from 'node:assert/strict'
import { organizationAccess, clearOrganizationSelection, readOrganizationSelection, resolveSelectedOrganization, saveOrganizationSelection } from '../lib/organization-selection.ts'

test('the selected organization survives a page reload and clears at sign-out', () => {
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) }, removeItem: (key: string) => { values.delete(key) } }
  saveOrganizationSelection('organization-b', storage)
  assert.equal(readOrganizationSelection(storage), 'organization-b')
  clearOrganizationSelection(storage)
  assert.equal(readOrganizationSelection(storage), '')
})

test('unavailable browser storage does not break selection flows', () => {
  const storage = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') }, removeItem: () => { throw new Error('blocked') } }
  assert.equal(readOrganizationSelection(storage), '')
  assert.doesNotThrow(() => saveOrganizationSelection('organization-a', storage))
  assert.doesNotThrow(() => clearOrganizationSelection(storage))
})

test('only uses the explicitly selected organization when it is still owned', () => {
  const organizations = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]
  assert.equal(resolveSelectedOrganization(organizations, '', 'b')?.name, 'B')
  assert.equal(resolveSelectedOrganization(organizations, 'a', 'b')?.name, 'A')
  assert.equal(resolveSelectedOrganization(organizations, '', ''), undefined)
  assert.equal(resolveSelectedOrganization(organizations, 'missing', 'b'), undefined)
})

test('only active organizations can be selected, including after suspension and restoration', () => {
  const first = { id: 'a', name: 'A', suspended_at: null }
  const second = { id: 'b', name: 'B', suspended_at: '2026-12-01' }
  const scorekeeper = { leagues: [{ role: 'scorekeeper' }], suspendedCount: 0 }
  assert.equal(resolveSelectedOrganization([first, second], 'b', 'a'), undefined)
  assert.equal(resolveSelectedOrganization([first, second], '', 'b'), undefined)
  assert.deepEqual(organizationAccess([first, second], scorekeeper), { destination: 'enter', active: [first], restricted: true })
  assert.equal(organizationAccess([first, { ...second, suspended_at: null }]).destination, 'choose')
  assert.equal(organizationAccess([second], scorekeeper).destination, 'scorekeeping')
  assert.equal(organizationAccess([], scorekeeper).destination, 'scorekeeping')
  assert.equal(organizationAccess([second], { leagues: [], suspendedCount: 0 }).destination, 'restricted')
  assert.equal(organizationAccess([], { leagues: [], suspendedCount: 1 }).destination, 'restricted')
  assert.equal(organizationAccess([]).destination, 'loading')
  assert.equal(organizationAccess([], { leagues: [], suspendedCount: 0 }).destination, 'unassigned')
})

test('a league official without an organization lands on the games list', () => {
  const destination = (role: string) => organizationAccess([], { leagues: [{ role }], suspendedCount: 0 }).destination
  for (const role of ['scorekeeper', 'timekeeper', 'statistician']) assert.equal(destination(role), 'scorekeeping')
  assert.equal(destination('unknown'), 'unassigned')
})
