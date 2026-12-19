import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ImportReview } from '../lib/phase6.ts'
import { mapHeaders, readRows, changeRow, importBody, reviewRows } from '../lib/roster-import-review.ts'

const headers = ['TEAM', ' division ', 'Last Name', 'First_name', 'DOB', 'Jersey #', 'Pos.']
const values = ['Hawks', 'U18', ' Ramos ', 'Jo', '2010-05-01', '00', 'PG']
const sheet = [headers, [], ['  '], values]
const mapping = mapHeaders(headers)
const rows = readRows(sheet, mapping, false)

test('matches reordered columns and preserves original worksheet numbers, including intervening blank rows', () => {
  assert.deepEqual(rows, [{
    row: 4, division: 'U18', team: 'Hawks', firstName: 'Jo', lastName: 'Ramos',
    dateOfBirth: '2010-05-01', jerseyNumber: '00', position: 'PG',
  }])
})

test('requires explicit mappings for ambiguous headers and rejects duplicated source columns', () => {
  const repeated = mapHeaders([...headers, 'First name'])
  assert.throws(() => readRows(sheet, repeated, false), /First name/)
  assert.throws(() => readRows(sheet, { ...mapping, lastName: mapping.firstName }, false), /once/)
  const minimal = [['Surname', 'Given', 'Born'], ['Park', 'Lee', '2010-09-02']]
  const manual = { ...mapHeaders(minimal[0]), firstName: 1, dateOfBirth: 2 }
  assert.throws(() => readRows(minimal, manual, false), /Division/)
  assert.equal(readRows(minimal, manual, true)[0].position, '')
})

test('single team ignores team and division columns and sends the registration only at body level', () => {
  const [item] = readRows(sheet, mapping, true)
  assert.equal(item.division, '')
  assert.equal(item.team, '')
  assert.deepEqual(importBody([item], new Set(), 'registered'), { rows: [item], seasonTeamId: 'registered' })
})

test('limits apply to nonblank records and never silently truncate', () => {
  assert.throws(() => readRows(sheet.slice(0, 3), mapping, false), /No player/)
  const full = [headers, [], ...Array(1000).fill(values)]
  assert.equal(readRows(full, mapping, false).at(-1)?.row, 1002)
  assert.throws(() => readRows([...full, values], mapping, false), /1,000/)
})

test('changing identity or team clears stale resolutions and preserves unrelated choices', () => {
  const chosen = { ...rows[0], playerId: 'p1', seasonTeamId: 'a' }
  const changed = changeRow(chosen, { firstName: 'Jane', jerseyNumber: '2' })
  assert.equal(changed.playerId, undefined)
  assert.equal(changed.seasonTeamId, 'a')
  assert.equal(changeRow(chosen, { division: 'Open' }).seasonTeamId, undefined)
  assert.equal(changeRow(chosen, { team: 'New', seasonTeamId: 'b' }).seasonTeamId, 'b')
  assert.equal(changeRow(chosen, { createNew: true }).playerId, undefined)
  assert.equal(changeRow({ ...changed, createNew: true }, { dateOfBirth: '2010-02-28' }).createNew, undefined)
  assert.equal(changeRow(chosen, { position: 'C' }).playerId, 'p1')
})

test('exclusions stay local, restoration or edits invalidate the last preview', () => {
  const data = [rows[0], { ...rows[0], row: 6, playerId: 'p2' }, { ...rows[0], row: 7 }, { ...rows[0], row: 8 }]
  const excluded = new Set([7])
  const body = importBody(data, excluded)
  assert.deepEqual(body.rows.map(item => item.row), [4, 6, 8])
  const review: ImportReview = { teams: [], revision: 'v1', rows: [
    { row: 8, action: 'skip', errors: [], matches: [] },
    { row: 4, action: 'create', errors: [], matches: [] },
    { row: 6, action: 'reuse', errors: [], matches: [] },
  ] }
  const checked = { body, review }
  const result = reviewRows(data, excluded, checked)
  assert.equal(result.ready, true)
  assert.equal(reviewRows(data, excluded, { ...checked, stale: true }).ready, false)
  const renamed = reviewRows([{ ...data[0], firstName: 'Lucia' }, ...data.slice(1)], excluded, checked)
  assert.equal(renamed.entries[0].result, undefined)
  assert.deepEqual(result.totals, { created: 1, reused: 1, skipped: 1 })
  assert.equal(reviewRows(data, new Set(), checked).ready, false)
  assert.equal(reviewRows(data, new Set([6, 7]), checked).ready, false)
  assert.equal(reviewRows([{ ...data[0], jerseyNumber: '12' }, ...data.slice(1)], excluded, checked).ready, false)
})

test('requires complete server results and explicit match decisions', () => {
  const body = importBody(rows, new Set())
  const match = { id: 'p', name: 'Jo Ramos', dateOfBirth: '2010-05-01' }
  const canSave = (items: ImportReview['rows']) =>
    reviewRows(rows, new Set(), { body, review: { rows: items, revision: 'v', teams: [] } }).ready
  assert.equal(canSave([]), false)
  for (const action of ['error', 'review', 'reuse', 'create'] as const) {
    assert.equal(canSave([{ row: 4, action, matches: [match], errors: [] }]), false)
  }
  assert.equal(canSave([{ row: 4, action: 'skip', matches: [match], errors: [] }]), true)
})
