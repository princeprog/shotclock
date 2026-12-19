import type { ImportBody, ImportReview, ImportRow } from './phase6'

export const columns = [
  { key: 'division', label: 'Division', aliases: ['division name'] },
  { key: 'team', label: 'Team', aliases: ['team name'] },
  { key: 'firstName', label: 'First name', aliases: ['given name'] },
  { key: 'lastName', label: 'Last name', aliases: ['family name', 'surname'] },
  { key: 'dateOfBirth', label: 'Date of birth', aliases: ['birth date', 'dob', 'birthday'] },
  { key: 'jerseyNumber', label: 'Jersey number', aliases: ['jersey', 'jersey no'] },
  { key: 'position', label: 'Position', aliases: ['pos'] },
] as const

export type Column = typeof columns[number]['key']
export type Mapping = Record<Column, number>
export type CheckedImport = { body: ImportBody; review: ImportReview; stale?: boolean }
export type RowCheck = ImportReview['rows'][number]
export type RowStatus = RowCheck['action'] | 'excluded' | 'unchecked' | 'changed'

export function fields(singleTeam: boolean) {
  return singleTeam ? columns.slice(2) : columns
}

const normalize = (value: string) => value.toLowerCase().replace(/[\s_.#-]+/g, '')

export function mapHeaders(headers: string[]): Mapping {
  const names = headers.map(normalize)
  return Object.fromEntries(columns.map(({ key, label, aliases }) => {
    const accepted = [label, ...aliases].map(normalize)
    const matches = names.flatMap((name, i) => accepted.includes(name) ? [i] : [])
    return [key, matches.length === 1 ? matches[0] : -1]
  })) as Mapping
}

export function readRows(sheet: string[][], mapping: Mapping, singleTeam: boolean): ImportRow[] {
  const selected = new Set<number>()
  for (const { key, label } of fields(singleTeam)) {
    const index = mapping[key]
    if (index < 0) {
      if (key === 'jerseyNumber' || key === 'position') continue
      throw new Error(`Choose a column for ${label}.`)
    }
    if (selected.has(index)) throw new Error('Use each spreadsheet column only once.')
    selected.add(index)
  }
  const rows: ImportRow[] = []
  for (const [index, cells] of sheet.entries()) {
    if (!index || !cells?.some(value => value?.trim())) continue
    if (rows.length === 1000) throw new Error('Import up to 1,000 players at a time. Split this sheet into smaller files.')
    const cell = (key: Column) => cells[mapping[key]]?.trim() ?? ''
    rows.push({
      row: index + 1,
      team: singleTeam ? '' : cell('team'),
      division: singleTeam ? '' : cell('division'),
      firstName: cell('firstName'),
      lastName: cell('lastName'),
      dateOfBirth: cell('dateOfBirth'),
      jerseyNumber: cell('jerseyNumber'),
      position: cell('position'),
    })
  }
  if (!rows.length) throw new Error('No player rows found. Put the column headings in the first row and players below.')
  return rows
}

export function changeRow(row: ImportRow, patch: Partial<Omit<ImportRow, 'row'>>): ImportRow {
  const next = { ...row, ...patch }
  if ((next.team !== row.team || next.division !== row.division) && !patch.seasonTeamId) delete next.seasonTeamId
  if (next.firstName !== row.firstName || next.lastName !== row.lastName || next.dateOfBirth !== row.dateOfBirth) {
    delete next.playerId
    delete next.createNew
  }
  if (patch.createNew) delete next.playerId
  if (patch.playerId) delete next.createNew
  return next
}

export function importBody(rows: ImportRow[], excluded: Set<number>, seasonTeamId?: string): ImportBody {
  return { rows: rows.filter(item => !excluded.has(item.row)), ...(seasonTeamId ? { seasonTeamId } : {}) }
}

function statusFor(item: ImportRow, result: RowCheck): RowStatus {
  if (result.errors.length && result.action !== 'review') return 'error'
  if (result.action === 'reuse' && !item.playerId) return 'review'
  if (result.action === 'create' && result.matches.length && !item.createNew) return 'review'
  return result.action
}

// Keep per-row feedback while editing, but bind approval to the entire immutable
// preview. Changing even one registration can invalidate another row's jersey.
export function reviewRows(rows: ImportRow[], excluded: Set<number>, checked?: CheckedImport) {
  const totals = { created: 0, reused: 0, skipped: 0 }
  const submitted = new Map(checked?.body.rows.map(item => [item.row, item]))
  const results = new Map(checked?.review.rows.map(result => [result.row, result]))
  let issues = 0
  let current = !!checked?.review.revision && !checked.stale && submitted.size === rows.length - excluded.size && results.size === submitted.size
  const entries = rows.map(item => {
    const result = results.get(item.row)
    let status: RowStatus
    if (excluded.has(item.row)) status = 'excluded'
    else if (submitted.get(item.row) !== item || !result) {
      current = false
      status = checked ? 'changed' : 'unchecked'
    } else {
      status = statusFor(item, result)
      if (status === 'reuse') totals.reused++
      if (status === 'create') totals.created++
      if (status === 'skip') totals.skipped++
      if (status === 'review' || status === 'error') issues++
    }
    const original = submitted.get(item.row)
    const samePlayer = original && original.firstName === item.firstName && original.lastName === item.lastName &&
      original.dateOfBirth === item.dateOfBirth
    return { item, result: samePlayer ? result : undefined, status }
  })
  return { entries, issues, totals, current, ready: current && !issues && submitted.size > 0 }
}
