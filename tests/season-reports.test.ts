import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import type { PlayerStatRow, ScheduleRow, StandingRow } from '../lib/phase6.ts'
import {
  reportDates, scheduleBounds, reportPath, reportSheets, orderedPlayers, checkedReport, printTables,
} from '../lib/season-reports.ts'

const info = { league: 'Metro', season: 'Summer', timeZone: 'Asia/Manila', generatedAt: '2027-02-01T02:00:00Z', audience: 'internal' as const }

test('preview and export scope filters by report type and encode search safely', () => {
  const settings = { seasonId: 's', divisionId: 'd', teamId: 'st', search: '  O & A+ ', status: 'completed' as const }
  assert.equal(reportPath({ ...settings, kind: 'player-stats' }, 'internal'),
    'seasons/s/reports/player-stats?audience=internal&divisionId=d&teamId=st&search=O+%26+A%2B')
  assert.equal(reportPath({ ...settings, kind: 'standings', divisionId: '' }, 'shareable', 'csv'),
    'seasons/s/reports/standings?audience=shareable&format=csv')
  assert.equal(reportPath({ ...settings, kind: 'schedule' }, 'shareable', 'print'),
    'seasons/s/reports/schedule?audience=shareable&divisionId=d&status=completed&format=print')
})

test('day range includes the entire last day in league time, even across DST', () => {
  const days = { first: '2026-03-08', last: '2026-03-08' }
  const zone = 'America/New_York'
  const bounds = scheduleBounds(days, zone)
  assert.deepEqual(bounds, { from: '2026-03-08T05:00:00.000Z', to: '2026-03-09T04:00:00.000Z' })
  assert.deepEqual(reportDates(bounds, zone), days)
  assert.deepEqual(reportDates({ to: '2026-12-31T16:00:00Z' }, info.timeZone), { first: '', last: '2026-12-31' })
  assert.deepEqual(scheduleBounds({ first: '', last: '' }, zone), { from: undefined, to: undefined })
})

test('a shareable preview or export never accepts internal rows', () => {
  const report = { ...info, rows: [] }
  assert.throws(() => checkedReport(report, 'shareable'))
  assert.equal(checkedReport(report, 'internal'), report)
})

test('schedule preserves zero scores, playoff placeholders and local dates', () => {
  const game: ScheduleRow = {
    division: '18U', stage: 'Semifinal', home: 'Falcons', away: 'Owls', venue: 'Court 1',
    scheduledAt: '2026-12-31T17:00:00Z', status: 'completed', homeScore: 0, awayScore: 20, forfeit: 'home',
  }
  const playoff = { ...game, home: 'Winner A', away: 'Winner B', venue: null, status: 'scheduled', scheduledAt: null, forfeit: null, homeScore: null, awayScore: null }
  const [sheet] = reportSheets({ ...info, kind: 'schedule', rows: [game, playoff] })
  const [final, pending] = sheet.rows
  assert.equal(final[sheet.headers.indexOf('Date')], '2027-01-01')
  assert.equal(final[sheet.headers.indexOf('Home score')], 0)
  assert.equal(final[sheet.headers.indexOf('Forfeiting team')], 'Falcons')
  assert.ok(pending.includes('Winner A'))
  assert.equal(pending[sheet.headers.indexOf('Away score')], null)
  const days = printTables({ ...info, kind: 'schedule', rows: [game, playoff] })
  assert.deepEqual(days.map(d => d.name), ['2027-01-01', 'Date to be confirmed'])
  assert.deepEqual(days[0].rows[0].slice(-2), ['Home forfeit', '0–20'])
  assert.equal(days[1].rows[0].at(-1), null)
})

test('standings keep API ranking, percentages and division even when grouped into individual worksheets', () => {
  const team: StandingRow = { division: 'Open', team: 'Owls', rank: 1, games: 4, wins: 3, losses: 1, winPct: 75, pointsFor: 160, pointsAgainst: 150, pointDifference: 10 }
  const sheets = reportSheets({ ...info, kind: 'standings', rows: [team, { ...team, division: '18U' }, { ...team, team: 'Falcons', rank: 2 }] })
  assert.deepEqual(sheets.map(s => s.name), ['Open', '18U'])
  assert.deepEqual(sheets[0].rows.map(r => r.slice(0, 3)), [['Open', 1, 'Owls'], ['Open', 2, 'Falcons']])
  assert.equal(sheets[0].rows[0][sheets[0].headers.indexOf('Win %')], 75)
  assert.deepEqual(sheets[1].headers, sheets[0].headers)
  const [division] = printTables({ ...info, kind: 'standings', rows: [team] })
  assert.equal(division.name, 'Open')
  assert.deepEqual(division.rows[0], sheets[0].rows[0].slice(1))
})

test('player ordering uses the selected measure across the entire dataset and keeps every zero-stat appearance', () => {
  const zero = { points: 0, rebounds: 0, assists: 0, blocks: 0, steals: 0, turnovers: 0, fouls: 0 }
  const player: PlayerStatRow = { division: 'Open', name: 'Sam', team: 'Falcons', jersey: null, games: 1, totals: zero, perGame: zero }
  const players = [player, { ...player, name: 'Ali', jersey: 0, games: 3, totals: { ...zero, points: 15 }, perGame: { ...zero, points: 5 } },
    { ...player, name: 'Kai', totals: { ...zero, points: 9 }, perGame: { ...zero, points: 9 } }]
  const sort = { key: 'points' as const, dir: 'desc' as const }
  assert.deepEqual(orderedPlayers(players, { measure: 'totals', sort }).map(p => p.name), ['Ali', 'Kai', 'Sam'])
  const sorted = orderedPlayers(players, { measure: 'perGame', sort })
  assert.deepEqual(sorted.map(p => p.name), ['Kai', 'Ali', 'Sam'])
  const [sheet] = reportSheets({ ...info, kind: 'player-stats', rows: sorted })
  assert.deepEqual(sheet.rows[1].slice(0, 6), ['Open', 'Falcons', 'Ali', 0, 3, 15])
  assert.equal(sheet.rows[1][sheet.headers.indexOf('Points per game')], 5)
  assert.deepEqual(sheet.rows[2].slice(0, 6), ['Open', 'Falcons', 'Sam', null, 1, 0])
  assert.equal(players[0].name, 'Sam')
  const [printed] = printTables({ ...info, kind: 'player-stats', rows: sorted })
  assert.deepEqual(printed.rows[1].slice(2, 5), ['#0 Ali', 3, '15\n5.0'])
  assert.equal(printed.rows[2][2], 'Sam')
})
