import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildAttentionItems, buildSetupSteps, dayLabel, divisionWinner, gamesProgress, groupGamesByDay, hasStandings, playoffProgress, type OverviewDivision, type PlayoffStatus, type SeasonOverviewData } from '../lib/season-overview.ts'

const division = (values: Partial<OverviewDivision>): OverviewDivision => ({ id: 'd', name: 'Open', teams: 4, players: 40, games: 6, completedGames: 0, scheduled: true, playoffs: null, standings: [], ...values })
const row = (name: string, wins: number, losses: number) => ({ id: name, name, wins, losses, pointDifference: 0 })
const playoffs = (stage: PlayoffStatus['stage'], champion: string | null = null): PlayoffStatus => ({ stage, champion, nextGame: null })
const overview = (values: Partial<SeasonOverviewData> = {}): SeasonOverviewData => ({
  totals: { divisions: 1, teams: 4, players: 40, venues: 1, games: 6, completedGames: 0 },
  live: [], upcoming: [], awaitingResults: { count: 0, games: [] }, recent: [], shortRosters: { count: 0, teams: [] },
  divisions: [division({})], ...values,
})

test('attention items list missing scores, schedules, rosters and venues in order', () => {
  const items = buildAttentionItems(overview({
    totals: { divisions: 2, teams: 6, players: 40, venues: 0, games: 6, completedGames: 0 },
    awaitingResults: { count: 2, games: [] },
    shortRosters: { count: 1, teams: [{ seasonTeamId: 's', name: 'Bala', divisionName: 'Open', players: 3 }] },
    divisions: [division({}), division({ id: 'e', name: 'Seniors', teams: 2, scheduled: false })],
  }), 'Christmas League')
  assert.deepEqual(items.map((item) => item.key), ['scores', 'schedule', 'rosters', 'venues'])
  assert.equal(items[0].title, '2 games need a final score')
  assert.equal(items[1].detail, 'Seniors')
  assert.equal(items[2].title, '1 team has fewer than 5 players')
  assert.equal(items[2].detail, 'Bala (Open)')
  assert.equal(items[3].title, 'No venues for Christmas League')
})

test('missing scores link to Games only for the ones the Overview does not list', () => {
  const [three] = buildAttentionItems(overview({ awaitingResults: { count: 3, games: [] } }), 'League')
  assert.equal(three.action, undefined)
  const [seven] = buildAttentionItems(overview({ awaitingResults: { count: 7, games: [] } }), 'League')
  assert.equal(seven.action, '4 more in Games')
})

test('a season with one division does not name it in attention items', () => {
  const items = buildAttentionItems(overview({
    shortRosters: { count: 6, teams: [{ seasonTeamId: 's', name: 'Bala', divisionName: 'Open', players: 3 }] },
    divisions: [division({ scheduled: false })],
  }), 'League')
  assert.equal(items[0].title, 'No games scheduled yet')
  assert.equal(items[0].detail, undefined)
  assert.equal(items[1].detail, 'Bala, and more')
})

test('a season with nothing to fix has no attention items', () => {
  assert.deepEqual(buildAttentionItems(overview(), 'League'), [])
})

test('divisions with fewer than two teams do not need a schedule', () => {
  assert.deepEqual(buildAttentionItems(overview({ divisions: [division({ teams: 1, scheduled: false })] }), 'League'), [])
})

test('setup steps follow what the draft season already has', () => {
  const empty = buildSetupSteps(overview({ totals: { divisions: 0, teams: 0, players: 0, venues: 0, games: 0, completedGames: 0 }, divisions: [] }), '2026-11-30', '2026-11-22')
  assert.deepEqual(empty.map((step) => step.done), [false, false, false, false, false])
  const ready = buildSetupSteps(overview(), '2026-11-30', '2026-12-01')
  assert.deepEqual(ready.map((step) => step.done), [true, true, true, true, false])
  assert.match(ready[4].detail, /start date has passed/)
  const unscheduled = buildSetupSteps(overview({ divisions: [division({ scheduled: false })] }), null, '2026-11-22')
  assert.equal(unscheduled[3].done, false)
})

test('games group under league-zone days with Today and Tomorrow labels', () => {
  const games = [
    { id: 'a', scheduled_at: '2026-11-22T01:00:00Z' },
    { id: 'b', scheduled_at: '2026-11-22T16:30:00Z' },
    { id: 'c', scheduled_at: '2026-11-23T17:00:00Z' },
    { id: 'd', scheduled_at: null },
  ]
  const groups = groupGamesByDay(games, 'Asia/Manila', '2026-11-22')
  assert.deepEqual(groups.map((group) => [group.label, group.games.map((game) => game.id)]), [
    ['Today', ['a']],
    ['Tomorrow', ['b']],
    [dayLabel('2026-11-24', '2026-11-22'), ['c']],
    ['Date not scheduled', ['d']],
  ])
})

test('games progress reads as scheduled, part played or played', () => {
  assert.equal(gamesProgress({ games: 0, completedGames: 0 }), null)
  assert.equal(gamesProgress({ games: 1, completedGames: 0 }), '1 game scheduled')
  assert.equal(gamesProgress({ games: 28, completedGames: 12 }), '12 of 28 games played')
  assert.equal(gamesProgress({ games: 28, completedGames: 28 }), '28 games played')
})

test('playoff progress starts after the round robin and ends with the champion', () => {
  assert.equal(playoffProgress(division({})), null)
  assert.equal(playoffProgress(division({ playoffs: playoffs('waiting') })), null)
  assert.equal(playoffProgress(division({ playoffs: playoffs('semifinals') })), 'Playoffs: semifinals')
  assert.equal(playoffProgress(division({ playoffs: playoffs('complete', 'Bala') })), 'Champion: Bala')
})

test('standings appear only after a result', () => {
  assert.equal(hasStandings(division({ standings: [row('Aces', 0, 0), row('Bala', 0, 0)] })), false)
  assert.equal(hasStandings(division({ standings: [row('Aces', 1, 0), row('Bala', 0, 1)] })), true)
})

test('a division is won by its champion, or by first place without playoffs', () => {
  const standings = [row('Aces', 3, 0), row('Bala', 2, 1)]
  assert.deepEqual(divisionWinner(division({ standings, playoffs: playoffs('complete', 'Bala') })), { name: 'Bala', label: 'Champion' })
  assert.deepEqual(divisionWinner(division({ standings })), { name: 'Aces', label: 'First place' })
  assert.equal(divisionWinner(division({ standings: [row('Aces', 0, 0)] })), null)
})

