import { test } from 'node:test'
import assert from 'node:assert/strict'
import { QueryObserver } from '@tanstack/react-query'
import { makeQueryClient } from '../lib/query-client.ts'
import { applyLeagueMutation, invalidateLeagueChange, leagueChangeForMutation, subscribeToCacheChanges } from '../lib/league-cache.ts'

const tick = () => new Promise<void>((resolve) => setImmediate(resolve))

test('league changes invalidate live scheduling diagnostics without treating checks as mutations', async () => {
  const client = makeQueryClient()
  const keys = [['schedule-estimate', 'seasons/s1/schedule', '{}'], ['schedule-validation', 'seasons/s1/schedule', '{}'], ['schedule-calendar', 's1', '{}']]
  for (const key of keys) client.setQueryData(key, {})
  await applyLeagueMutation(client, 'seasons/s1/schedule/validate', 'POST', {}, {})
  for (const key of keys) assert.equal(client.getQueryState(key)?.isInvalidated, false)
  await applyLeagueMutation(client, 'games/g1', 'PATCH', {}, {})
  for (const key of keys) assert.equal(client.getQueryState(key)?.isInvalidated, true)
  client.clear()
})

test('editing an official refreshes the directory and games without reloading the workspace', async () => {
  const client = makeQueryClient()
  const keys = ['leagues/l1/scorekeepers', 'scorekeeping/games', 'organizations', 'seasons/s1/games']
  for (const path of keys) client.setQueryData(['league', path], {})
  await applyLeagueMutation(client, 'league-members/member', 'PATCH', { role: 'timekeeper' }, {})
  assert.deepEqual(keys.map(path => client.getQueryState(['league', path])?.isInvalidated), [true, true, false, false])
  client.clear()
})

test('moving a roster entry invalidates both its previous and new team rosters', async () => {
  const client = makeQueryClient()
  client.setQueryData(['league', 'season-teams/old/roster'], [])
  client.setQueryData(['league', 'season-teams/new/roster'], [])
  await applyLeagueMutation(client, 'rosters/r1', 'PATCH', { seasonTeamId: 'new' }, { season_team_id: 'new' })
  assert.equal(client.getQueryState(['league', 'season-teams/old/roster'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'season-teams/new/roster'])?.isInvalidated, true)
  client.clear()
})

test('team registration invalidates roster correction destinations', async () => {
  const client = makeQueryClient()
  client.setQueryData(['league', 'seasons/s1/teams?correction=all'], [])
  client.setQueryData(['league', 'seasons/s2/teams?correction=all'], [])
  await applyLeagueMutation(client, 'seasons/s1/teams', 'POST', { teamId: 't1' }, { season_id: 's1', team_id: 't1' })
  assert.equal(client.getQueryState(['league', 'seasons/s1/teams?correction=all'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'seasons/s2/teams?correction=all'])?.isInvalidated, false)
  client.clear()
})

test('team changes invalidate every cached page and filter of the team list', async () => {
  const client = makeQueryClient()
  const paths = [
    'organizations/o1/teams?seasonId=s1&page=1&pageSize=10',
    'organizations/o1/teams?seasonId=s1&page=2&pageSize=10&divisionId=d1',
    'organizations/o1/teams?seasonId=s1&page=1&pageSize=20&search=hawks',
  ]
  for (const path of paths) client.setQueryData(['league', path], { items: [], page: 1, pageSize: 10, total: 0, totalPages: 1 })
  await applyLeagueMutation(client, 'seasons/s1/teams', 'POST', { teamId: 't1' }, { season_id: 's1', team_id: 't1' })
  for (const path of paths) assert.equal(client.getQueryState(['league', path])?.isInvalidated, true, path)
  client.clear()
})

test('a league query is reused on remount and refetches only when invalidated', async () => {
  const client = makeQueryClient()
  let requests = 0
  const options = { queryKey: ['league', 'seasons/s1/standings'], queryFn: async () => ++requests }
  const first = new QueryObserver(client, options)
  const stopFirst = first.subscribe(() => {})
  await first.refetch()
  assert.equal(requests, 1)
  stopFirst()
  const second = new QueryObserver(client, options)
  const stopSecond = second.subscribe(() => {})
  await tick()
  assert.equal(requests, 1)
  await applyLeagueMutation(client, 'games/game1/score', 'POST', { homeScore: 90, awayScore: 80 }, { season_id: 's1' })
  assert.equal(requests, 2)
  stopSecond()
  client.clear()
})

test('a score change invalidates only the affected season games, standings and dashboard', async () => {
  const client = makeQueryClient()
  const paths = ['organizations', 'organizations/o1/leagues', 'organizations/o1/teams', 'leagues/l1/venues', 'seasons/s1/games?status=scheduled&page=1', 'seasons/s1/standings', 'seasons/s1/dashboard', 'seasons/s1/teams', 'seasons/s2/games?status=completed', 'seasons/s2/standings']
  for (const path of paths) client.setQueryData(['league', path], [])
  await applyLeagueMutation(client, 'games/g1/score', 'POST', {}, { season_id: 's1' })
  const invalidated = paths.filter((path) => client.getQueryState(['league', path])?.isInvalidated)
  assert.deepEqual(invalidated, ['seasons/s1/games?status=scheduled&page=1', 'seasons/s1/standings', 'seasons/s1/dashboard'])
  client.clear()
})

test('roster, team and venue changes affect their related cached views', async () => {
  const client = makeQueryClient()
  client.setQueryData(['league', 'organizations/o1/leagues'], [{ id: 'l1' }])
  client.setQueryData(['league', 'organizations/o1/teams?search=hawks'], [{ id: 't1', season_id: 's1' }, { id: 't1', season_id: 's2' }])
  for (const path of ['season-teams/st1/roster', 'season-teams/st1/roster?search=lee', 'season-teams/st2/roster', 'seasons/s1/standings', 'seasons/s2/games?status=scheduled', 'seasons/s3/standings', 'leagues/l1/venues', 'organizations/o1/venues']) client.setQueryData(['league', path], [])
  await applyLeagueMutation(client, 'rosters/r1', 'PATCH', {}, { season_team_id: 'st1' })
  assert.equal(client.getQueryState(['league', 'season-teams/st1/roster'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'season-teams/st1/roster?search=lee'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'season-teams/st2/roster'])?.isInvalidated, false)
  const team = leagueChangeForMutation(client, 'teams/t1', 'PATCH', {}, { id: 't1', league_id: 'l1' })
  assert.deepEqual(team.seasonIds, ['s1', 's2'])
  await invalidateLeagueChange(client, team)
  assert.equal(client.getQueryState(['league', 'seasons/s1/standings'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'seasons/s2/games?status=scheduled'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'seasons/s3/standings'])?.isInvalidated, false)
  assert.equal(client.getQueryState(['league', 'leagues/l1/venues'])?.isInvalidated, false)
  await applyLeagueMutation(client, 'leagues/l1/venues', 'POST', {}, { id: 'v1', league_id: 'l1' })
  assert.equal(client.getQueryState(['league', 'leagues/l1/venues'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'organizations/o1/venues'])?.isInvalidated, true)
  client.clear()
})

test('other-tab changes invalidate matching queries and session changes clear the cache', async () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { value: {}, configurable: true })
  const client = makeQueryClient()
  client.setQueryData(['league', 'seasons/s1/standings'], [])
  client.setQueryData(['league', 'seasons/s2/standings'], [])
  let sessions = 0
  const stop = subscribeToCacheChanges(client, () => { sessions++ })
  const otherTab = new BroadcastChannel('shotclock-cache-v1')
  try {
    otherTab.postMessage({ senderId: 'another-tab', type: 'league-change', change: { kind: 'game', action: 'score', seasonId: 's1' } })
    await new Promise<void>((resolve) => setTimeout(resolve, 50))
    assert.equal(client.getQueryState(['league', 'seasons/s1/standings'])?.isInvalidated, true)
    assert.equal(client.getQueryState(['league', 'seasons/s2/standings'])?.isInvalidated, false)
    otherTab.postMessage({ senderId: 'another-tab', type: 'session-change' })
    await new Promise<void>((resolve) => setTimeout(resolve, 50))
    assert.equal(sessions, 1)
    assert.equal(client.getQueryCache().getAll().length, 0)
  } finally {
    otherTab.close(); stop(); client.clear()
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

test('season and venue edits invalidate dependent views without refreshing other leagues', async () => {
  const client = makeQueryClient()
  client.setQueryData(['league', 'organizations/o1/leagues'], [{ id: 'l1' }])
  client.setQueryData(['league', 'leagues/l1/seasons'], [{ id: 's1' }, { id: 's2' }])
  client.setQueryData(['league', 'season-teams/st1'], { season_id: 's1' })
  client.setQueryData(['league', 'season-teams/st3'], { season_id: 's3' })
  for (const path of ['organizations/o1/seasons?page=1', 'organizations/o1/teams', 'seasons/s1', 'seasons/s3', 'leagues/l1/venues', 'seasons/s1/games', 'seasons/s2/dashboard', 'seasons/s3/games']) client.setQueryData(['league', path], [])
  await applyLeagueMutation(client, 'venues/v1', 'PATCH', {}, { league_id: 'l1' })
  assert.equal(client.getQueryState(['league', 'seasons/s1/games'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'seasons/s2/dashboard'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'seasons/s3/games'])?.isInvalidated, false)
  await applyLeagueMutation(client, 'seasons/s1', 'PATCH', {}, { league_id: 'l1' })
  assert.equal(client.getQueryState(['league', 'organizations/o1/seasons?page=1'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'organizations/o1/teams'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'seasons/s1'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'seasons/s3'])?.isInvalidated, false)
  assert.equal(client.getQueryState(['league', 'season-teams/st1'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'season-teams/st3'])?.isInvalidated, false)
  client.clear()
})


test('draft registration corrections refresh affected team and roster views', async () => {
  const client = makeQueryClient()
  for (const path of ['organizations/o1/teams', 'leagues/l1/teams', 'seasons/s1/teams', 'seasons/s1/standings', 'seasons/s1/dashboard', 'season-teams/st1', 'season-teams/st1/roster', 'seasons/s2/standings']) client.setQueryData(['league', path], {})
  await applyLeagueMutation(client, 'season-teams/st1', 'PATCH', { divisionId: 'd2' }, { id: 'st1', season_id: 's1', league_id: 'l1', team_id: 't1' })
  for (const path of ['organizations/o1/teams', 'leagues/l1/teams', 'seasons/s1/teams', 'seasons/s1/standings', 'seasons/s1/dashboard', 'season-teams/st1']) assert.equal(client.getQueryState(['league', path])?.isInvalidated, true, path)
  assert.equal(client.getQueryState(['league', 'seasons/s2/standings'])?.isInvalidated, false)
  await applyLeagueMutation(client, 'rosters/r1', 'DELETE', undefined, { season_team_id: 'st1' })
  assert.equal(client.getQueryState(['league', 'season-teams/st1/roster'])?.isInvalidated, true)
  client.clear()
})

test('schedule previews do not invalidate, while saves and game changes refresh schedule status', async () => {
  const client = makeQueryClient()
  client.setQueryData(['league', 'seasons/s1/divisions'], [{ id: 'd1', season_id: 's1' }])
  const paths = ['divisions/d1/schedule/status', 'divisions/d2/schedule/status', 'seasons/s1/games?page=1', 'seasons/s1/dashboard', 'seasons/s1/standings', 'seasons/s2/games', 'organizations/o1/leagues']
  for (const path of paths) client.setQueryData(['league', path], [])
  await applyLeagueMutation(client, 'divisions/d1/schedule/preview', 'POST', {}, {})
  await applyLeagueMutation(client, 'divisions/d1/playoffs/preview', 'POST', {}, {})
  assert.deepEqual(paths.filter((path) => client.getQueryState(['league', path])?.isInvalidated), [])
  await applyLeagueMutation(client, 'divisions/d1/schedule', 'POST', {}, {})
  assert.deepEqual(paths.filter((path) => client.getQueryState(['league', path])?.isInvalidated), ['divisions/d1/schedule/status', 'seasons/s1/games?page=1', 'seasons/s1/dashboard', 'seasons/s1/standings'])
  client.clear()
})

test('game deletion and scoring refresh schedule status even with empty responses', async () => {
  const client = makeQueryClient()
  for (const path of ['divisions/d1/schedule/status', 'divisions/d2/schedule/status', 'seasons/s1/games', 'seasons/s1/standings', 'seasons/s1/dashboard']) client.setQueryData(['league', path], [])
  await applyLeagueMutation(client, 'games/g1', 'DELETE', undefined, {})
  for (const path of ['divisions/d1/schedule/status', 'divisions/d2/schedule/status', 'seasons/s1/games', 'seasons/s1/standings', 'seasons/s1/dashboard']) assert.equal(client.getQueryState(['league', path])?.isInvalidated, true, path)
  client.clear()
})

test('playoff saves and final scores invalidate the affected division status', async () => {
  const client = makeQueryClient()
  client.setQueryData(['league', 'seasons/s1/divisions'], [{ id: 'd1' }])
  for (const path of ['divisions/d1/schedule/status', 'divisions/d2/schedule/status', 'seasons/s1/games', 'seasons/s1/standings']) client.setQueryData(['league', path], [])
  await applyLeagueMutation(client, 'divisions/d1/playoffs', 'POST', {}, {})
  assert.equal(client.getQueryState(['league', 'divisions/d1/schedule/status'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'divisions/d2/schedule/status'])?.isInvalidated, false)
  client.setQueryData(['league', 'divisions/d1/schedule/status'], [])
  await applyLeagueMutation(client, 'games/g1/score', 'POST', {}, { season_id: 's1', division_id: 'd1' })
  assert.equal(client.getQueryState(['league', 'divisions/d1/schedule/status'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'seasons/s1/standings'])?.isInvalidated, true)
  client.clear()
})

test('forfeits refresh the same scoped queries as scores', async () => {
  const client = makeQueryClient()
  const paths = ['divisions/d1/schedule/status', 'divisions/d2/schedule/status', 'seasons/s1/games', 'seasons/s1/standings', 'seasons/s1/dashboard', 'seasons/s2/games', 'organizations/o1/leagues']
  for (const path of paths) client.setQueryData(['league', path], [])
  await applyLeagueMutation(client, 'games/g1/forfeit', 'POST', { forfeitingTeamId: 't1' }, { season_id: 's1', division_id: 'd1' })
  assert.deepEqual(paths.filter((path) => client.getQueryState(['league', path])?.isInvalidated), ['divisions/d1/schedule/status', 'seasons/s1/games', 'seasons/s1/standings', 'seasons/s1/dashboard'])
  client.clear()
})

test('editing a game refreshes only its own schedule history', async () => {
  const client = makeQueryClient()
  for (const path of ['games/g1/schedule-history', 'games/g2/schedule-history']) client.setQueryData(['league', path], [])
  await applyLeagueMutation(client, 'games/g1', 'PATCH', {}, { season_id: 's1' })
  assert.equal(client.getQueryState(['league', 'games/g1/schedule-history'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'games/g2/schedule-history'])?.isInvalidated, false)
  client.clear()
})


test('season previews leave every cached query untouched', async () => {
  const client = makeQueryClient()
  const paths = ['divisions/d1/schedule/status', 'seasons/s1/schedule/status', 'seasons/s1/games', 'seasons/s2/games']
  for (const path of paths) client.setQueryData(['league', path], [])
  for (const kind of ['schedule', 'playoffs']) await applyLeagueMutation(client, `seasons/s1/${kind}/preview?scope=season`, 'POST', {}, {})
  for (const path of paths) assert.equal(client.getQueryState(['league', path])?.isInvalidated, false, path)
  client.clear()
})

test('season saves refresh all their division statuses and related season views', async () => {
  for (const kind of ['schedule', 'playoffs']) {
    const client = makeQueryClient()
    client.setQueryData(['league', 'seasons/s1/divisions'], [{ id: 'd1' }, { id: 'd2' }])
    client.setQueryData(['league', 'seasons/s2/divisions'], [{ id: 'd3' }])
    const affected = ['divisions/d1/schedule/status', 'divisions/d2/schedule/status', 'divisions/unknown/schedule/status', 'seasons/s1/schedule/status', 'seasons/s1/games?scope=season', 'seasons/s1/standings', 'seasons/s1/dashboard']
    const unaffected = ['divisions/d3/schedule/status', 'seasons/s2/schedule/status', 'seasons/s2/games', 'seasons/s2/standings', 'seasons/s2/dashboard']
    for (const path of [...affected, ...unaffected]) client.setQueryData(['league', path], [])
    await applyLeagueMutation(client, `seasons/s1/${kind}`, 'POST', {}, {})
    for (const path of affected) assert.equal(client.getQueryState(['league', path])?.isInvalidated, true, `${kind}: ${path}`)
    for (const path of unaffected) assert.equal(client.getQueryState(['league', path])?.isInvalidated, false, `${kind}: ${path}`)
    client.clear()
  }
})

test('division saves and game results also refresh the affected season schedule status', async () => {
  for (const [path, result] of [['divisions/d1/schedule', {}], ['games/g1/score', { season_id: 's1', division_id: 'd1' }], ['seasons/s1/games', {}]] as const) {
    const client = makeQueryClient()
    client.setQueryData(['league', 'seasons/s1/divisions'], [{ id: 'd1' }])
    for (const status of ['seasons/s1/schedule/status', 'seasons/s2/schedule/status']) client.setQueryData(['league', status], {})
    await applyLeagueMutation(client, path, 'POST', {}, result)
    assert.equal(client.getQueryState(['league', 'seasons/s1/schedule/status'])?.isInvalidated, true, path)
    assert.equal(client.getQueryState(['league', 'seasons/s2/schedule/status'])?.isInvalidated, false, path)
    client.clear()
  }
})


test('season saves conservatively refresh division status when cached membership is stale', async () => {
  const client = makeQueryClient()
  client.setQueryData(['league', 'seasons/s2/divisions'], [{ id: 'd1' }])
  client.setQueryData(['league', 'divisions/d1/schedule/status'], {})
  await client.invalidateQueries({ queryKey: ['league', 'seasons/s2/divisions'] })
  await applyLeagueMutation(client, 'seasons/s1/schedule', 'POST', {}, {})
  assert.equal(client.getQueryState(['league', 'divisions/d1/schedule/status'])?.isInvalidated, true)
  client.clear()
})

test('season saves refresh another tab using its own division membership', async () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { value: {}, configurable: true })
  const client = makeQueryClient()
  client.setQueryData(['league', 'seasons/s1/divisions'], [{ id: 'd1' }])
  client.setQueryData(['league', 'seasons/s2/divisions'], [{ id: 'd2' }])
  for (const path of ['divisions/d1/schedule/status', 'divisions/d2/schedule/status', 'seasons/s1/schedule/status']) client.setQueryData(['league', path], {})
  const stop = subscribeToCacheChanges(client, () => {})
  const otherTab = new BroadcastChannel('shotclock-cache-v1')
  try {
    otherTab.postMessage({ senderId: 'another-tab', type: 'league-change', change: { kind: 'game', action: 'create', seasonId: 's1' } })
    await new Promise<void>((resolve) => setTimeout(resolve, 50))
    assert.equal(client.getQueryState(['league', 'divisions/d1/schedule/status'])?.isInvalidated, true)
    assert.equal(client.getQueryState(['league', 'divisions/d2/schedule/status'])?.isInvalidated, false)
    assert.equal(client.getQueryState(['league', 'seasons/s1/schedule/status'])?.isInvalidated, true)
  } finally {
    otherTab.close(); stop(); client.clear()
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})


test('team creation, registration, correction and removal refresh the affected season schedule status', async () => {
  const mutations = [
    ['leagues/l1/teams', 'POST', { name: 'Tigers', seasonId: 's1' }, { id: 't1' }],
    ['seasons/s1/teams', 'POST', { teamId: 't1' }, { season_id: 's1' }],
    ['season-teams/st1', 'PATCH', { divisionId: 'd2' }, { season_id: 's1' }],
    ['season-teams/st1', 'DELETE', undefined, { season_id: 's1' }],
  ] as const
  for (const [path, method, body, result] of mutations) {
    const client = makeQueryClient()
    for (const status of ['seasons/s1/schedule/status?view=all', 'seasons/s2/schedule/status']) client.setQueryData(['league', status], {})
    await applyLeagueMutation(client, path, method, body, result)
    assert.equal(client.getQueryState(['league', 'seasons/s1/schedule/status?view=all'])?.isInvalidated, true, `${method} ${path}`)
    assert.equal(client.getQueryState(['league', 'seasons/s2/schedule/status'])?.isInvalidated, false, `${method} ${path}`)
    client.clear()
  }
})

test('team changes with unknown season scope refresh all season schedule statuses', async () => {
  for (const [path, method, body, result] of [
    ['leagues/l1/teams', 'POST', { name: 'Tigers' }, { id: 't1' }],
    ['season-teams/st1', 'DELETE', undefined, {}],
  ] as const) {
    const client = makeQueryClient()
    for (const status of ['seasons/s1/schedule/status', 'seasons/s2/schedule/status']) client.setQueryData(['league', status], {})
    await applyLeagueMutation(client, path, method, body, result)
    for (const status of ['seasons/s1/schedule/status', 'seasons/s2/schedule/status']) assert.equal(client.getQueryState(['league', status])?.isInvalidated, true, `${method} ${path}: ${status}`)
    client.clear()
  }
})

test('season status and season edits refresh only their season schedule status', async () => {
  for (const [path, method] of [['seasons/s1/status', 'POST'], ['seasons/s1', 'PATCH']] as const) {
    const client = makeQueryClient()
    for (const status of ['seasons/s1/schedule/status', 'seasons/s2/schedule/status']) client.setQueryData(['league', status], {})
    await applyLeagueMutation(client, path, method, {}, {})
    assert.equal(client.getQueryState(['league', 'seasons/s1/schedule/status'])?.isInvalidated, true, path)
    assert.equal(client.getQueryState(['league', 'seasons/s2/schedule/status'])?.isInvalidated, false, path)
    client.clear()
  }
})
test('roster changes and new venues refresh the season overview', async () => {
  const client = makeQueryClient()
  client.setQueryData(['league', 'leagues/l1/seasons'], [{ id: 's1' }])
  for (const path of ['seasons/s1/dashboard', 'seasons/s2/dashboard', 'seasons/s1/standings']) client.setQueryData(['league', path], {})
  await applyLeagueMutation(client, 'season-teams/st1/roster', 'POST', {}, { id: 'r1' })
  assert.equal(client.getQueryState(['league', 'seasons/s1/dashboard'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'seasons/s2/dashboard'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'seasons/s1/standings'])?.isInvalidated, false)
  for (const path of ['seasons/s1/dashboard', 'seasons/s2/dashboard']) client.setQueryData(['league', path], {})
  await applyLeagueMutation(client, 'leagues/l1/venues', 'POST', {}, { id: 'v1', league_id: 'l1' })
  assert.equal(client.getQueryState(['league', 'seasons/s1/dashboard'])?.isInvalidated, true)
  assert.equal(client.getQueryState(['league', 'seasons/s2/dashboard'])?.isInvalidated, false)
  client.clear()
})


test('live plays refresh nothing while finishing a live game refreshes results and scorekeeping', async () => {
  const client = makeQueryClient()
  const paths = ['seasons/s1/games', 'seasons/s1/standings', 'seasons/s1/dashboard', 'scorekeeping/games', 'games/g1/live', 'organizations/o1/leagues']
  for (const path of paths) client.setQueryData(['league', path], {})
  for (const route of ['games/g1/live/events', 'games/g1/live/events/e1/void', 'games/g1/live/clock', 'games/g1/live/period', 'games/g1/live/claim', 'games/g1/live/displays']) await applyLeagueMutation(client, route, 'POST', {}, {})
  await applyLeagueMutation(client, 'games/g1/live/displays/d1', 'DELETE', {}, {})
  assert.deepEqual(paths.filter((path) => client.getQueryState(['league', path])?.isInvalidated), [])
  await applyLeagueMutation(client, 'games/g1/live/finish', 'POST', {}, { gameId: 'g1' })
  assert.deepEqual(paths.filter((path) => client.getQueryState(['league', path])?.isInvalidated), ['seasons/s1/games', 'seasons/s1/standings', 'seasons/s1/dashboard', 'scorekeeping/games', 'games/g1/live'])
  client.clear()
})

test('setup progress refreshes after setup changes but not live scoring, and setup actions only replace it', async () => {
  const client = makeQueryClient()
  const setup = ['league', 'organizations/o1/setup']
  const leagues = ['league', 'organizations/o1/leagues']
  client.setQueryData(setup, { steps: [] })
  client.setQueryData(leagues, [])
  await applyLeagueMutation(client, 'games/g1/live/finish', 'POST', {}, {})
  assert.equal(client.getQueryState(setup)?.isInvalidated, false)
  await applyLeagueMutation(client, 'leagues/l1/venues', 'POST', { name: 'Gym' }, { id: 'v1' })
  assert.equal(client.getQueryState(setup)?.isInvalidated, true)
  await applyLeagueMutation(client, 'organizations/o1/setup', 'PATCH', { action: 'dismiss' }, { state: { dismissedAt: 'now' } })
  assert.deepEqual(client.getQueryData(setup), { state: { dismissedAt: 'now' } })
  assert.equal(client.getQueryState(setup)?.isInvalidated, false)
  assert.equal(client.getQueryState(leagues)?.isInvalidated, false)
  client.clear()
})
