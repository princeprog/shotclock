import { formatGameTime, zonedDate, zonedDayStart } from './league-time.ts'
import { sortRows, type SortState } from './table-sort.ts'
import type { Audience, PlayerStatRow, ReportKind, ScheduleRow, SeasonReport, StandingRow, StatLine } from './phase6.ts'

export type ReportFilters = {
  kind: ReportKind
  seasonId: string
  divisionId?: string
  status?: 'scheduled' | 'completed'
  from?: string
  to?: string
  teamId?: string
  search?: string
}
export type ReportFormat = 'xlsx' | 'csv' | 'print'
export type ReportData =
  | ({ kind: 'schedule' } & SeasonReport<ScheduleRow>)
  | ({ kind: 'standings' } & SeasonReport<StandingRow>)
  | ({ kind: 'player-stats' } & SeasonReport<PlayerStatRow>)
export type ReportTable = { name: string; headers: string[]; rows: (string | number | null)[][] }
export const reportTitles = { schedule: 'Schedule & results', standings: 'Standings', 'player-stats': 'Player statistics' }

export function reportPath(filters: ReportFilters, audience: Audience, format?: ReportFormat) {
  const { seasonId, kind, divisionId, teamId, status, search, from, to } = filters
  const params = new URLSearchParams({ audience })
  if (divisionId) params.set('divisionId', divisionId)
  if (kind === 'schedule') {
    if (status) params.set('status', status)
    if (from) params.set('from', from)
    if (to) params.set('to', to)
  }
  if (kind === 'player-stats') {
    if (teamId) params.set('teamId', teamId)
    if (search?.trim()) params.set('search', search.trim())
  }
  if (format) params.set('format', format)
  return `seasons/${seasonId}/reports/${kind}?${params}`
}

export function checkedReport<T extends SeasonReport<unknown>>(data: T, audience: Audience): T {
  if (data.audience !== audience || !Array.isArray(data.rows)) {
    throw new Error('This report could not be verified. Refresh and try again.')
  }
  return data
}

// Calendar controls display inclusive dates. The API uses a half-open interval of instants.
export function reportDates({ from, to }: Pick<ReportFilters, 'from' | 'to'>, zone: string) {
  return {
    first: from ? zonedDate(from, zone) : '',
    last: to ? zonedDate(new Date(Date.parse(to) - 1).toISOString(), zone) : '',
  }
}

export function scheduleBounds({ first, last }: { first: string; last: string }, zone: string) {
  const next = last && new Date(last + 'T00:00:00Z')
  if (next) next.setUTCDate(next.getUTCDate() + 1)
  return {
    from: first ? zonedDayStart(first, zone) : undefined,
    to: next ? zonedDayStart(next.toISOString().slice(0, 10), zone) : undefined,
  }
}

export const statColumns = [
  ['points', 'PTS', 'Points'], ['rebounds', 'REB', 'Rebounds'], ['assists', 'AST', 'Assists'],
  ['steals', 'STL', 'Steals'], ['blocks', 'BLK', 'Blocks'], ['turnovers', 'TO', 'Turnovers'], ['fouls', 'PF', 'Personal fouls'],
] as const
export type StatKey = 'name' | 'team' | 'division' | 'games' | keyof StatLine
export type PlayerOrder = { measure: 'totals' | 'perGame'; sort: SortState<StatKey> }

export function orderedPlayers(rows: PlayerStatRow[], { measure, sort }: PlayerOrder) {
  if (!sort) return rows
  // Preserve the server's order for ties. Sort all matching players before paging.
  return sortRows(rows, sort, {
    name: row => row.name, team: row => row.team, division: row => row.division, games: row => row.games,
    points: row => row[measure].points, rebounds: row => row[measure].rebounds, assists: row => row[measure].assists,
    steals: row => row[measure].steals, blocks: row => row[measure].blocks, turnovers: row => row[measure].turnovers,
    fouls: row => row[measure].fouls,
  })
}

function label(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1).replaceAll('_', ' ')
}

export function reportSheets(data: ReportData): ReportTable[] {
  const name = reportTitles[data.kind]
  if (data.kind === 'schedule') {
    return [{
      name,
      headers: ['Date', 'Time', 'Division', 'Stage', 'Home', 'Away', 'Venue', 'Status', 'Home score', 'Away score', 'Forfeiting team'],
      rows: data.rows.map(game => [
        game.scheduledAt ? zonedDate(game.scheduledAt, data.timeZone) : null,
        game.scheduledAt ? formatGameTime(game.scheduledAt, data.timeZone) : null,
        game.division, label(game.stage), game.home, game.away, game.venue, label(game.status),
        game.homeScore, game.awayScore, game.forfeit ? game[game.forfeit] : null,
      ]),
    }]
  }
  if (data.kind === 'standings') {
    const divisions = new Map<string, ReportTable>()
    const headers = ['Division', 'Rank', 'Team', 'Games', 'Wins', 'Losses', 'Win %', 'Points for', 'Points against', 'Difference']
    for (const t of data.rows) {
      const table: ReportTable = divisions.get(t.division) ?? { name: t.division, headers, rows: [] }
      table.rows.push([t.division, t.rank, t.team, t.games, t.wins, t.losses, t.winPct, t.pointsFor, t.pointsAgainst, t.pointDifference])
      divisions.set(t.division, table)
    }
    return [...divisions.values()]
  }
  return [{
    name,
    headers: ['Division', 'Team', 'Player', 'Jersey', 'Games', ...statColumns.map(c => c[2]), ...statColumns.map(c => c[2] + ' per game')],
    rows: data.rows.map(p => [
      p.division, p.team, p.name, p.jersey, p.games, ...statColumns.map(([key]) => p.totals[key]),
      ...statColumns.map(([key]) => p.perGame[key]),
    ]),
  }]
}

// Printed schedules repeat the date above each group. Player reports stack the two
// measures under the same seven column headings so they fit on both A4 and Letter.
export function printTables(data: ReportData): ReportTable[] {
  if (data.kind === 'standings') {
    return reportSheets(data).map(({ name, headers, rows }) => ({
      name, headers: headers.slice(1), rows: rows.map(row => row.slice(1)),
    }))
  }
  if (data.kind === 'schedule') {
    const days = new Map<string, ReportTable>()
    const headers = ['Time', 'Division', 'Stage', 'Home', 'Away', 'Venue', 'Status', 'Score']
    for (const game of data.rows) {
      const name = game.scheduledAt ? zonedDate(game.scheduledAt, data.timeZone) : 'Date to be confirmed'
      const day: ReportTable = days.get(name) ?? { name, headers, rows: [] }
      day.rows.push([
        game.scheduledAt ? formatGameTime(game.scheduledAt, data.timeZone) : null,
        game.division, label(game.stage), game.home, game.away, game.venue,
        game.forfeit ? label(game.forfeit) + ' forfeit' : label(game.status),
        game.homeScore !== null && game.awayScore !== null ? `${game.homeScore}–${game.awayScore}` : null,
      ])
      days.set(name, day)
    }
    return [...days.values()]
  }
  return [{
    name: 'Totals / per game',
    headers: ['Division', 'Team', 'Player', 'GP', ...statColumns.map(c => c[1])],
    rows: data.rows.map(p => [
      p.division, p.team, p.jersey === null ? p.name : `#${p.jersey} ${p.name}`, p.games,
      ...statColumns.map(([key]) => `${p.totals[key]}\n${p.perGame[key].toFixed(1)}`),
    ]),
  }]
}
