import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const source = readFileSync(new URL('../components/schedule-generator.tsx', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText
const game = (divisionId, divisionName, round, homeName) => ({ divisionId, divisionName, round, homeName, awayName: 'Away', homeTeamId: homeName, awayTeamId: 'away', stage: 'preliminary', scheduledAt: '2026-01-05T01:00:00.000Z', venueId: 'court', durationMinutes: 60 })
const response = { games: [game('b', 'Boys', 2, 'B2'), game('a', 'Adults', 1, 'A1'), game('b', 'Boys', 1, 'B1')], warnings: ['Check availability'], divisions: [{ id: 'b', name: 'Boys', teamCount: 4, playoffs: true }, { id: 'a', name: 'Adults', teamCount: 3, playoffs: false }, { id: 'c', name: 'Junior', teamCount: 1, reason: 'Not enough teams' }] }
function nodes(element) {
  if (element == null || typeof element === 'boolean') return []
  if (Array.isArray(element)) return element.flatMap(nodes)
  if (typeof element !== 'object') return [element]
  return [element, ...nodes(element.props?.children)]
}
const readyDivisions = [{ id: 'b', name: 'Boys', teamCount: 2, hasSchedule: false, canGeneratePreliminary: true, playoffStage: null, teams: [{ id: 'B1', name: 'B1' }, { id: 'B2', name: 'B2' }] }]

function harness(result = response, diagnostics = {}) {
  const state = []; let cursor = 0; const calls = []; let estimateData; let estimateError
  const context = { exports: {}, document: { getElementById: () => null }, window: { setTimeout: (callback) => { callback(); return 1 }, clearTimeout() {} }, require(name) {
    if (name === 'react') return {
      useState(initial) { const i = cursor++; if (!(i in state)) state[i] = initial; return [state[i], (value) => { state[i] = typeof value === 'function' ? value(state[i]) : value }] },
      useRef(initial) { const i = cursor++; return state[i] ??= { current: initial } },
      useId() { return 'test-' + cursor++ },
      useEffect(effect) { effect() }, useSyncExternalStore(_subscribe, getSnapshot) { return getSnapshot() },
    }
    if (name === '@tanstack/react-query') return { useQueryClient: () => 'client', useQuery: ({ queryKey, enabled }) => ({ isFetching: queryKey[0] === 'schedule-validation' && !!diagnostics.checking, isError: queryKey[0] === 'schedule-estimate' && !!estimateError, error: estimateError, data: queryKey[0] === 'league' ? { divisions: diagnostics.statusDivisions ?? readyDivisions, lastPreliminaryGameAt: diagnostics.lastPreliminaryGameAt ?? null } : queryKey[0] === 'schedule-estimate' ? estimateData : enabled ? queryKey[0] === 'schedule-validation' ? { issues: diagnostics.issues ?? [], existingGames: diagnostics.existingGames ?? [] } : { games: [] } : undefined, async refetch() { if (diagnostics.error) { estimateError = new Error(diagnostics.error); return { error: estimateError } } estimateData = { capacity: diagnostics.capacity ?? 100, required: diagnostics.required ?? 3, playoffs: diagnostics.playoffs ?? null, divisions: diagnostics.divisions ?? [], maxGamesPerTeam: diagnostics.maxGamesPerTeam ?? null, limitedBy: diagnostics.limitedBy ?? null }; return { data: estimateData } } }), useMutation: (options) => ({ isPending: false, isError: false, reset() {}, async mutate(input) { try { const value = await options.mutationFn(input); options.onSuccess?.(value, input) } catch (error) { options.onError?.(error) } } }) }
    if (name === '@/lib/league-client') return { leagueRequest: async (...args) => { calls.push(args); return args[0].endsWith('/preview') ? result : args[0].endsWith('/suggest') ? (diagnostics.suggestions ?? { suggestions: [] }) : {} } }
    if (name.startsWith('@/components/ui/')) return new Proxy({}, { get: (_target, key) => key })
    if (name === '@/components/schedule-preview-calendar') return { SchedulePreviewCalendar: 'SchedulePreviewCalendar' }
    if (name === '@/components/playoff-bracket') return { PlayoffBracketBoard: 'PlayoffBracketBoard' }
    if (name === '@/lib/schedule-navigation-guard') return { confirmDiscardSchedulePreview: () => true }
    if (name === '@/lib/game-time') return { joinGameTime: () => '', splitGameTime: () => ({}) }
    if (name === '@/lib/league-time') return require('../lib/league-time.ts')
    return require(name)
  } }
  vm.runInNewContext(compiled, context)
  const props = { seasonId: 's1', seasonName: 'Summer', seasonStart: '2026-01-01', seasonEnd: '2026-02-01', venues: [{ id: 'court', name: 'Court' }, { id: 'court2', name: 'Court 2' }], timeZone: 'Asia/Manila', onClose() {}, onSaved() {} }
  const render = () => { cursor = 0; context.exports.ScheduleGenerator(props); cursor = 0; return nodes(context.exports.ScheduleGenerator(props)) }
  const setup = () => {
    let tree = render()
    tree.find((n) => n.type === 'ToggleGroup' && n.props['aria-label']?.startsWith('Playing days')).props.onValueChange(['1'])
    tree = render()
    tree.find((n) => n.type === 'label' && nodes(n).includes('Court')).props.children[0].props.onCheckedChange(true)
  }
  const preview = async () => { await render().find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} }); await new Promise(setImmediate) }
  return { render, setup, preview, calls, props }
}

test('season preview uses shared options and shows divisions, skipped reasons and grouped games', async () => {
  const h = harness(); h.setup()
  let tree = h.render()
  // The round robin no longer asks about playoffs; they are chosen on the playoff page.
  assert.ok(!tree.some((n) => n.type === 'label' && nodes(n).includes('Include playoffs')))
  await h.preview(); tree = h.render()
  assert.equal(h.calls[0][0], 'seasons/s1/schedule/preview')
  assert.deepEqual(Object.keys(h.calls[0][3]).sort(), ['availability', 'format', 'playoffs'])
  const text = tree.filter((n) => typeof n === 'string' || typeof n === 'number').join(' ').replace(/\s+/g, ' ')
  for (const value of ['Boys', 'Adults', 'Junior', 'Not enough teams', 'Check availability', '3', 'Round 1', 'Round 2']) assert.ok(text.includes(value), value)
  assert.ok(text.indexOf('Boys') < text.indexOf('B1'))
  assert.ok(text.indexOf('B1') < text.indexOf('B2'))
  assert.ok(text.indexOf('B2') < text.lastIndexOf('Adults'))
})

test('save keeps preview order, exact included divisions and edits, without display names', async () => {
  const h = harness(); h.setup()
  h.render().find((n) => n.type === 'label' && nodes(n).includes('Court 2')).props.children[0].props.onCheckedChange(true)
  await h.preview()
  let tree = h.render()
  const date = tree.find((n) => n.type?.name === 'ScheduleDate' && n.props.id === 'schedule-game-date-0')
  date.props.onChange('2026-01-06')
  tree = h.render()
  tree.find((n) => n.type === 'Select' && n.props.value === 'court' && nodes(n).some((child) => child.props?.id === 'schedule-game-venue-0')).props.onValueChange('court2')
  tree = h.render()
  tree.find((n) => n.type === 'Button' && nodes(n).includes('Save schedule')).props.onClick()
  await new Promise(setImmediate)
  const [path, , , body] = h.calls[1]
  assert.equal(path, 'seasons/s1/schedule')
  assert.equal(JSON.stringify(body.availability), JSON.stringify(h.calls[0][3].availability))
  assert.deepEqual(Array.from(body.divisionIds), ['b', 'a'])
  assert.deepEqual(Array.from(body.games, (g) => g.homeTeamId), ['B2', 'A1', 'B1'])
  assert.equal(body.games[0].divisionId, 'b')
  assert.equal(body.games[0].venueId, 'court2')
  assert.equal(body.games[0].scheduledAt, '2026-01-06T01:00:00.000Z')
  for (const g of body.games) for (const key of ['divisionName', 'homeName', 'awayName']) assert.equal(key in g, false)
})

const dateField = (tree, id) => tree.find((node) => node.type?.name === 'ScheduleDate' && node.props.id === id)
const previewButton = (tree) => tree.find((node) => node.type === 'Button' && nodes(node).includes('Preview schedule'))
const textOf = (tree) => tree.filter((node) => typeof node === 'string' || typeof node === 'number').join(' ')
const fourTeams = [{ ...readyDivisions[0], teamCount: 4 }]
const bracketGame = (stage, round, homeTeamId, homeName, awayTeamId, awayName, scheduledAt) => ({ divisionId: 'b', divisionName: 'Boys', round, stage, homeTeamId, homeName, awayTeamId, awayName, scheduledAt, venueId: 'court', durationMinutes: 60 })

test('the round robin and playoffs are requested together, with playoff dates after the round robin', async () => {
  const h = harness(response, { statusDivisions: fourTeams }); h.setup()
  let tree = h.render()
  assert.equal(dateField(tree, 'schedule-playoff-start-date').props.minDate, '2026-02-02')
  assert.equal(dateField(tree, 'schedule-playoff-start-date').props.value, '2026-02-02')
  assert.equal(dateField(tree, 'schedule-playoff-end-date').props.value, '2026-02-08')
  await h.preview()
  const [path, , , body] = h.calls[0]
  assert.equal(path, 'seasons/s1/schedule/preview')
  assert.deepEqual(Object.keys(body).sort(), ['availability', 'format', 'playoffDates', 'playoffTeams', 'playoffs', 'thirdPlace'])
  // Divisions of four teams cannot have a top-eight bracket, so the request stays at the top four.
  assert.equal(body.playoffTeams, 4)
  assert.deepEqual(JSON.parse(JSON.stringify(body.playoffDates)), { startDate: '2026-02-02', endDate: '2026-02-08' })
  assert.equal(body.availability.endDate, '2026-02-01')
  // A playoff date inside the round robin is rejected before any request.
  dateField(h.render(), 'schedule-playoff-start-date').props.onChange('2026-02-01')
  tree = h.render()
  assert.match(textOf(tree), /Choose playoff dates on or after Feb 2, 2026\./)
  await h.preview()
  assert.equal(h.calls.length, 1)
  // Without playoffs only the round robin is requested.
  tree.find((n) => n.type === 'label' && nodes(n).includes('Schedule playoffs')).props.children[0].props.onCheckedChange(false)
  await h.preview()
  assert.deepEqual(Object.keys(h.calls[1][3]).sort(), ['availability', 'format', 'playoffs'])
  assert.equal(h.calls[1][3].playoffs, false)
})

test('a division with eight teams can bracket the top eight, and smaller divisions keep the top four', async () => {
  const statusDivisions = [{ ...readyDivisions[0], teamCount: 8 }, { ...readyDivisions[0], id: 'a', name: 'Adults', teamCount: 5 }]
  const h = harness(response, { statusDivisions })
  let tree = h.render()
  tree.find((n) => n.type === 'ToggleGroup' && String(n.props['aria-label']).startsWith('Playing days')).props.onValueChange(['1'])
  tree = h.render()
  tree.find((n) => n.type === 'label' && nodes(n).includes('Court')).props.children[0].props.onCheckedChange(true)
  tree = h.render()
  const size = tree.find((n) => n.type === 'ToggleGroup' && n.props['aria-label'] === 'Teams in the playoffs')
  assert.deepEqual(Array.from(size.props.value), ['4'])
  size.props.onValueChange(['8'])
  tree = h.render()
  assert.match(textOf(tree), /Quarterfinals 1 vs 8, 4 vs 5, 2 vs 7 and 3 vs 6/)
  assert.match(textOf(tree), /Boys\s+Round robin and playoffs · top 8/)
  assert.match(textOf(tree), /Adults\s+Round robin and playoffs · top 4/)
  await h.preview()
  assert.equal(h.calls[0][3].playoffTeams, 8)
})

test('a division with its round robin already scheduled gets only playoffs, after its last game in the league time zone', async () => {
  const statusDivisions = [{ ...fourTeams[0], canGeneratePreliminary: false, hasSchedule: true, playoffStage: 'semifinal' }]
  const h = harness(response, { statusDivisions, lastPreliminaryGameAt: '2026-01-03T16:30:00.000Z' }) // January 4 in Manila.
  h.setup()
  const tree = h.render()
  assert.equal(dateField(tree, 'schedule-start-date'), undefined)
  assert.match(textOf(tree), /Every division already has its round robin\./)
  assert.match(textOf(tree), /Boys\s+Playoffs/)
  assert.equal(dateField(tree, 'schedule-playoff-start-date').props.minDate, '2026-01-05')
  await h.preview()
  const { availability, playoffDates } = h.calls[0][3]
  assert.deepEqual(JSON.parse(JSON.stringify(playoffDates)), { startDate: '2026-01-05', endDate: '2026-01-11' })
  assert.equal(availability.startDate, '2026-01-05')
})

const manual = { ...fourTeams[0], manualPreliminaries: true, canGeneratePreliminary: false, playoffStage: 'semifinal' }
const playoffToggle = (tree) => tree.find((n) => n.type === 'label' && nodes(n).includes('Schedule playoffs')).props.children[0]

test('manual preliminaries enable a playoff-only preview and save with the selected size and third place', async () => {
  const statusDivisions = [{ ...manual, teamCount: 8 }, { ...manual, id: 'a', name: 'Adults' }]
  const result = { warnings: [], divisions: statusDivisions.map((division) => ({ ...division, roundRobin: false, playoffs: true, playoffTeams: division.teamCount })),
    games: [bracketGame('quarterfinal', 1, 'b:seed-1', '1st seed', 'b:seed-8', '8th seed', '2026-01-05T01:00:00.000Z'),
      { ...bracketGame('semifinal', 1, 'a:seed-1', '1st seed', 'a:seed-4', '4th seed', '2026-01-05T02:00:00.000Z'), divisionId: 'a', divisionName: 'Adults' }] }
  const h = harness(result, { statusDivisions, lastPreliminaryGameAt: '2026-01-03T16:30:00Z', required: 0, playoffs: { required: 12, capacity: 15 } })
  h.setup()
  let tree = h.render()
  assert.equal(dateField(tree, 'schedule-start-date'), undefined)
  assert.equal(dateField(tree, 'schedule-playoff-start-date').props.minDate, '2026-01-05')
  assert.equal(playoffToggle(tree).props.checked, true)
  assert.equal(tree.some((n) => n.props?.id === 'schedule-pace'), false)
  const help = tree.find((n) => n.type === 'p' && n.props.id === playoffToggle(tree).props['aria-describedby'])
  assert.match(textOf(nodes(help)), /when all preliminary games are final/)
  assert.match(textOf(tree), /Manual preliminary games and results stay in place/)
  assert.doesNotMatch(textOf(tree), /Every division already has its round robin/)
  tree.find((n) => n.type === 'ToggleGroup' && n.props['aria-label'] === 'Teams in the playoffs').props.onValueChange(['8'])
  tree.find((n) => n.type === 'label' && nodes(n).includes('Include a third-place game')).props.children[0].props.onCheckedChange(true)
  tree = h.render()
  assert.match(textOf(tree), /Boys\s+Playoffs only · top 8/)
  assert.match(textOf(tree), /Adults\s+Playoffs only · top 4/)
  await h.preview()
  assert.equal(h.calls[0][3].playoffTeams, 8)
  assert.equal(h.calls[0][3].thirdPlace, true)
  assert.equal(h.calls[0][3].availability.startDate, '2026-01-05')
  assert.equal(h.calls[0][3].availability.pace, 'compact')
  tree = h.render()
  const review = tree.find((n) => n.type === 'section' && n.props['aria-labelledby'] === 'schedule-preview-heading')
  assert.match(textOf(nodes(review)), /Playoffs only · top 8/)
  tree.find((n) => n.type === 'Button' && nodes(n).includes('Save schedule')).props.onClick()
  await new Promise(setImmediate)
  const payload = h.calls.at(-1)[3]
  assert.deepEqual(Array.from(payload.divisionIds), ['b', 'a'])
  assert.deepEqual(Array.from(payload.games, (game) => game.stage), ['quarterfinal', 'semifinal'])
  assert.equal(payload.games[0].awayTeamId, 'b:seed-8')
})

test('a manual division shows missing teams even when all playoff controls are unavailable', async () => {
  const blocked = { ...manual, playoffStage: null, preliminaryReason: 'Existing games.', playoffReason: 'Schedule a preliminary game for Lions before adding playoffs.' }
  const h = harness(response, { statusDivisions: [blocked] })
  const tree = h.render()
  assert.equal(playoffToggle(tree).props.disabled, true)
  assert.equal(previewButton(tree).props.disabled, true)
  assert.match(textOf(tree), /Boys\s+Schedule a preliminary game for Lions/)
  assert.doesNotMatch(textOf(tree), /Every division already has its round robin|Playoffs need a division with at least four teams/)
  await h.preview()
  assert.equal(h.calls.length, 0)
})

test('turning off manual playoffs explains how to enable preview without regenerating preliminaries', async () => {
  const h = harness(response, { statusDivisions: [manual] })
  playoffToggle(h.render()).props.onCheckedChange(false)
  const tree = h.render()
  assert.equal(previewButton(tree).props.disabled, true)
  assert.match(textOf(tree), /Turn on playoffs to add a bracket/)
  playoffToggle(tree).props.onCheckedChange(true)
  assert.equal(previewButton(h.render()).props.disabled, false)
})

test('a playoff-only capacity shortfall shows the court slots needed and skipped divisions', async () => {
  const h = harness(response, { statusDivisions: [manual], lastPreliminaryGameAt: '2026-01-03T16:30:00Z',
    required: 0, capacity: 0, playoffs: { required: 3, capacity: 2 }, divisions: [
      { ...manual, roundRobin: false, playoffs: true }, { id: 'c', name: 'Junior', teamCount: 3, reason: 'Playoffs need at least four registered teams.' },
    ] })
  h.setup()
  await h.preview()
  const dialog = nodes(h.render().find((n) => n.type === 'Dialog'))
  assert.match(textOf(dialog), /Not enough playoff court time/)
  assert.match(textOf(dialog), /Games needed\s+3\s+Open court slots\s+2/)
  assert.match(textOf(dialog), /Junior.*four registered teams/)
  assert.equal(h.calls.length, 0)
})

test('a mixed season distinguishes available round-robin slots from a playoff shortfall', async () => {
  const h = harness(response, { statusDivisions: [manual, { ...readyDivisions[0], id: 'c', name: 'Junior' }],
    required: 1, capacity: 10, playoffs: { required: 3, capacity: 1 } })
  h.setup()
  await h.preview()
  const dialog = nodes(h.render().find((n) => n.type === 'Dialog'))
  assert.match(textOf(dialog), /Round robin\s+Games needed\s+1\s+Open court slots\s+10\s+Enough/)
  assert.match(textOf(dialog), /Playoffs\s+Games needed\s+3\s+Open court slots\s+1\s+2\s+short/)
  assert.equal(h.calls.length, 0)
})

test('preview is unavailable when every division has its round robin and playoffs are off', async () => {
  const statusDivisions = [{ ...readyDivisions[0], canGeneratePreliminary: false, hasSchedule: true, playoffStage: null, preliminaryReason: 'This division already has preliminary games or a generated schedule.' }]
  const h = harness(response, { statusDivisions }); h.setup()
  const tree = h.render()
  assert.equal(previewButton(tree).props.disabled, true)
  assert.match(textOf(tree), /Playoffs need a division with at least four teams\./)
  await h.preview()
  assert.equal(h.calls.length, 0)
})

test('playoff date validation explains reversed and overlong ranges before preview', async () => {
  const h = harness(response, { statusDivisions: fourTeams }); h.setup()
  dateField(h.render(), 'schedule-playoff-end-date').props.onChange('2026-02-01')
  assert.ok(h.render().includes('Choose playoff dates on or after Feb 2, 2026.'))
  dateField(h.render(), 'schedule-playoff-start-date').props.onChange('2026-02-10')
  dateField(h.render(), 'schedule-playoff-end-date').props.onChange('2026-02-09')
  assert.ok(h.render().includes('The end date must be on or after the start date.'))
  dateField(h.render(), 'schedule-playoff-end-date').props.onChange('2027-02-11')
  assert.ok(h.render().includes('Choose a date range of 366 days or fewer.'))
  await h.preview()
  assert.equal(h.calls.length, 0)
})

test('the review shows each playoff bracket with seeds and saves it with the round robin', async () => {
  const playoffs = { ...response, divisions: [{ id: 'b', name: 'Boys', teamCount: 4, roundRobin: true, playoffs: true }], games: [game('b', 'Boys', 1, 'B1'),
    bracketGame('semifinal', 1, 'b:seed-1', '1st seed', 'b:seed-4', '4th seed', '2026-02-02T01:00:00.000Z'), bracketGame('semifinal', 1, 'b:seed-2', '2nd seed', 'b:seed-3', '3rd seed', '2026-02-02T02:00:00.000Z'),
    bracketGame('final', 2, 'b:semifinal-1:winner', '1st seed / 4th seed winner', 'b:semifinal-2:winner', '2nd seed / 3rd seed winner', '2026-02-02T03:00:00.000Z')] }
  const h = harness(playoffs, { statusDivisions: fourTeams }); h.setup(); await h.preview()
  let tree = h.render()
  assert.match(textOf(tree), /Round 1/)
  assert.match(textOf(tree), /Semifinals/)
  assert.match(textOf(tree), /Championship/)
  tree.find((n) => n.type === 'ToggleGroup' && n.props['aria-label'] === 'Review view').props.onValueChange(['bracket'])
  tree = h.render()
  const board = tree.find((n) => n.type === 'PlayoffBracketBoard')
  assert.deepEqual(board.props.divisions.map((division) => division.name), ['Boys'])
  const bracket = board.props.divisions[0]
  assert.deepEqual(bracket.games.map((item) => [item.stage, item.home.seed, item.away.seed, item.home.waiting]), [['semifinal', 1, 4, true], ['semifinal', 2, 3, true], ['final', null, null, true]])
  assert.equal(bracket.games[0].venue, 'Court')
  tree.find((n) => n.type === 'Button' && nodes(n).includes('Save schedule')).props.onClick()
  await new Promise(setImmediate)
  const [path, , , body] = h.calls.at(-1)
  assert.equal(path, 'seasons/s1/schedule')
  assert.deepEqual(Array.from(body.games, (item) => item.stage), ['preliminary', 'semifinal', 'semifinal', 'final'])
  assert.deepEqual(JSON.parse(JSON.stringify(body.playoffDates)), { startDate: '2026-02-02', endDate: '2026-02-08' })
})

test('the dedicated page switches from setup to review and can return to settings', async () => {
  const h = harness(); h.props.presentation = 'page'; h.setup()
  let tree = h.render()
  assert.ok(tree.some((node) => node.type === 'ol' && node.props['aria-label'] === 'Schedule progress'))
  await h.preview(); tree = h.render()
  assert.ok(tree.some((node) => node.type === 'div' && node.props.hidden === true))
  assert.ok(tree.some((node) => node.type === 'Button' && nodes(node).includes('Save schedule')))
  tree.find((node) => node.type === 'Button' && nodes(node).includes('Edit settings')).props.onClick()
  tree = h.render()
  assert.equal(tree.some((node) => node.type === 'div' && node.props.hidden === true), false)
  assert.equal(tree.some((node) => node.type === 'Button' && nodes(node).includes('Save schedule')), false)
})

test('preview cannot be saved after switching seasons', async () => {
  const h = harness(); h.setup(); await h.preview()
  h.props.seasonId = 's2'
  const tree = h.render()
  assert.equal(tree.some((n) => n.type === 'Button' && nodes(n).includes('Save schedule')), false)
})

test('rejects a preview that assigns a game to a skipped division', async () => {
  const bad = { ...response, games: [game('c', 'Junior', 1, 'A')] }
  const h = harness(bad); h.setup(); await h.preview()
  const tree = h.render()
  assert.ok(tree.includes('The preview contained incomplete game details. Please try again.'))
  assert.equal(tree.some((n) => n.type === 'Button' && nodes(n).includes('Save schedule')), false)
})

const capacityDialog = (tree) => tree.some((n) => n.type === 'Dialog')

test('capacity opens in a dialog only after requesting a preview and explains a shortfall', async () => {
  const h = harness(response, { capacity: 1 }); h.setup()
  let tree = h.render()
  assert.equal(capacityDialog(tree), false)
  assert.equal(tree.find((n) => n.type === 'Button' && nodes(n).includes('Preview schedule')).props.disabled, false)
  await h.preview()
  tree = h.render()
  assert.equal(capacityDialog(tree), true)
  const text = tree.filter((n) => typeof n === 'string' || typeof n === 'number').join(' ')
  assert.match(text, /Schedule can’t be generated yet/)
  assert.match(text, /Not enough court time/)
  assert.match(text, /2 games don’t fit in the selected dates, playing windows and courts\./)
  assert.match(text, /2\s+short/)
  assert.match(text, /Select the other court and add playing time\./)
  assert.match(text, /Extend the end date by about \d+ weeks\./)
  assert.equal(h.calls.length, 0)
  tree.find((n) => n.type === 'Input' && n.props.id === 'schedule-duration').props.onChange({ target: { value: '90' } })
  assert.equal(capacityDialog(h.render()), false)
})

test('a quick fix in the capacity dialog changes the setting and rechecks capacity', async () => {
  const h = harness(response, { capacity: 1 }); h.setup(); await h.preview()
  h.render().find((n) => n.type === 'Button' && nodes(n).includes('Select all courts')).props.onClick()
  h.render()
  await new Promise(setImmediate)
  const tree = h.render()
  assert.equal(capacityDialog(tree), true)
  assert.match(tree.filter((n) => typeof n === 'string' || typeof n === 'number').join(' '), /2\s+of\s+2/)
  assert.equal(tree.some((n) => n.type === 'Button' && nodes(n).includes('Select all courts')), false)
})

test('the preview starts without a dialog when capacity is sufficient', async () => {
  const h = harness(); h.setup(); await h.preview()
  assert.equal(capacityDialog(h.render()), false)
  assert.equal(h.calls[0][0], 'seasons/s1/schedule/preview')
})

test('explains when no division can be scheduled', async () => {
  const h = harness(response, { required: 0, divisions: [{ id: 'c', name: 'Junior', teamCount: 1, reason: 'At least two teams are required.' }] }); h.setup(); await h.preview()
  const text = h.render().filter((n) => typeof n === 'string').join(' ')
  assert.match(text, /No divisions are ready/)
  assert.match(text, /At least two teams are required/)
  assert.equal(h.calls.length, 0)
})

test('reports a failed capacity check and lets the organizer retry', async () => {
  const h = harness(response, { error: 'Service unavailable' }); h.setup(); await h.preview()
  const tree = h.render()
  assert.match(tree.filter((n) => typeof n === 'string').join(' '), /Capacity check unavailable.*Service unavailable/)
  assert.ok(tree.some((n) => n.type === 'Button' && nodes(n).includes('Try again')))
  assert.equal(tree.find((n) => n.type === 'Button' && nodes(n).includes('Preview schedule')).props.disabled, false)
  assert.equal(h.calls.length, 0)
})

test('conflicts and pending checks both prevent saving', async () => {
  for (const diagnostics of [{ issues: [{ index: 0, message: 'Venue conflict: choose another time.' }] }, { checking: true }]) {
    const h = harness(response, diagnostics); h.setup(); await h.preview()
    const tree = h.render()
    const save = tree.find((n) => n.type === 'Button' && nodes(n).includes('Save schedule'))
    assert.equal(save.props.disabled, true)
    save.props.onClick()
    assert.equal(h.calls.length, 1)
  }
})


test('conflicts name the related game and team, and the summary jumps to the first game', async () => {
  const issues = [
    { index: 0, type: 'venue', message: 'Venue conflict: this court is already booked.', with: { kind: 'existing', id: 'old' } },
    { index: 1, type: 'team', teamId: 'A1', message: 'Team conflict: a team is playing.', with: { kind: 'draft', index: 2 } },
    { index: 2, type: 'team', teamId: 'B1', message: 'Team conflict: a team is playing.', with: { kind: 'draft', index: 1 } },
  ]
  const existingGames = [{ id: 'old', scheduledAt: '2026-01-05T02:00:00.000Z', venueName: 'Court', homeName: 'X', awayName: 'Y', divisionName: 'Other' }]
  const h = harness(response, { issues, existingGames }); h.setup(); await h.preview()
  let tree = h.render()
  const text = tree.filter((n) => typeof n === 'string' || typeof n === 'number').join(' ')
  assert.match(text, /With X vs Y \(Other\) · Jan 5, 2026, 10:00 AM · Court/)
  assert.match(text, /A1 · With B1 vs Away · Jan 5, 2026, 9:00 AM · Court/)
  const summary = tree.find((n) => n.type === 'ul' && n.props['aria-label'] === 'Conflicts by type')
  const buttons = nodes(summary).filter((n) => n.type === 'Button')
  assert.deepEqual(buttons.map((button) => button.props['aria-label']), ['Court booked: 1 game', 'Team overlap: 2 games'])
  buttons[1].props.onClick()
  tree = h.render()
  assert.ok(tree.some((n) => n.type === 'Accordion' && n.props.value.includes('1')))
})

const label = (node) => nodes(node).filter((n) => typeof n === 'string' || typeof n === 'number').join('')

test('review opens with a compact summary and no capacity dialog', async () => {
  const h = harness(); h.setup(); await h.preview()
  const tree = h.render()
  assert.equal(capacityDialog(tree), false)
  const heading = tree.find((n) => n.type === 'h3' && n.props.id === 'schedule-preview-heading')
  assert.equal(label(heading), '3 games')
  const text = tree.filter((n) => typeof n === 'string' || typeof n === 'number').join(' ')
  assert.match(text, /2 divisions · Jan 5, 2026 · Asia\/Manila/)
  assert.match(text, /No conflicts/)
  assert.doesNotMatch(text, /Select a game to adjust/)
})

test('capacity check blocks a preview when pacing leaves too few dates', async () => {
  const divisions = [{ id: 'b', name: '18 under', teamCount: 8, gameCount: 28, gamesPerTeam: 7 }]
  const h = harness(response, { maxGamesPerTeam: 3, limitedBy: 'weekly', required: 28, divisions }); h.setup(); await h.preview()
  const text = h.render().filter((n) => typeof n === 'string' || typeof n === 'number').join(' ')
  assert.match(text, /Weekly pacing needs more weeks/)
  assert.match(text, /Each team plays up to 7 games, one per week, but only 3 weeks fit between Jan 1 and Feb 1, 2026\./)
  assert.match(text, /18 under/)
  assert.match(text, /4 weeks short/)
  assert.match(text, /Extend the end date by 4 weeks\./)
  assert.equal(h.calls.length, 0)
})

test('unplaced games block saving until a suggested slot places them', async () => {
  const unplaced = [{ divisionId: 'a', divisionName: 'Adults', homeTeamId: 'A2', awayTeamId: 'A3', homeName: 'A2', awayName: 'A3', round: 2, stage: 'preliminary', reason: 'No court is free.', reasonCode: 'venues_busy' }]
  const h = harness({ ...response, unplaced }, { suggestions: { suggestions: [{ scheduledAt: '2026-01-12T01:00:00.000Z', venueId: 'court' }] } }); h.setup(); await h.preview()
  let tree = h.render()
  const text = tree.filter((n) => typeof n === 'string' || typeof n === 'number').join(' ')
  assert.match(text, /Not scheduled/)
  assert.match(text, /Courts are booked at every open slot/)
  assert.ok(tree.some((n) => n.type === 'span' && n.props.title === 'No court is free.'))
  assert.equal(tree.find((n) => n.type === 'Button' && nodes(n).includes('Save schedule')).props.disabled, true)
  const section = tree.find((n) => n.type === 'section' && n.props['aria-labelledby'] === 'schedule-unplaced-heading')
  nodes(section).find((n) => n.type === 'Button' && nodes(n).includes('Find open slots')).props.onClick()
  await new Promise(setImmediate)
  const [path, , , body] = h.calls[1]
  assert.equal(path, 'seasons/s1/schedule/suggest')
  assert.deepEqual(JSON.parse(JSON.stringify(body.target)), { game: { divisionId: 'a', homeTeamId: 'A2', awayTeamId: 'A3', round: 2, stage: 'preliminary' } })
  assert.equal(body.games.length, 3)
  assert.equal('pinned' in body, false)
  tree = h.render()
  nodes(tree.find((n) => n.type === 'section' && n.props['aria-labelledby'] === 'schedule-unplaced-heading')).find((n) => n.type === 'Button' && label(n).startsWith('Use')).props.onClick()
  tree = h.render()
  assert.equal(tree.some((n) => n.type === 'section' && n.props['aria-labelledby'] === 'schedule-unplaced-heading'), false)
  tree.find((n) => n.type === 'Button' && nodes(n).includes('Save schedule')).props.onClick()
  await new Promise(setImmediate)
  const saved = h.calls.at(-1)[3].games
  assert.equal(saved.length, 4)
  assert.deepEqual(JSON.parse(JSON.stringify(saved[3])), { divisionId: 'a', homeTeamId: 'A2', awayTeamId: 'A3', round: 2, stage: 'preliminary', scheduledAt: '2026-01-12T01:00:00.000Z', venueId: 'court', durationMinutes: 60 })
})

test('a draft game can move to a suggested open slot', async () => {
  const h = harness(response, { suggestions: { suggestions: [{ scheduledAt: '2026-01-06T03:00:00.000Z', venueId: 'court' }] } }); h.setup(); await h.preview()
  let tree = h.render()
  tree.find((n) => n.type === 'Button' && nodes(n).includes('Find open slots')).props.onClick()
  await new Promise(setImmediate)
  // Games are listed by division and round, so the first game shown is preview game 2 (Boys, round 1).
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls[1][3].target)), { index: 2 })
  tree = h.render()
  const use = tree.find((n) => n.type === 'Button' && label(n).startsWith('Use'))
  assert.match(label(use), /Tue, Jan 6, 11:00 AM · Court/)
  use.props.onClick()
  tree = h.render()
  tree.find((n) => n.type === 'Button' && nodes(n).includes('Save schedule')).props.onClick()
  await new Promise(setImmediate)
  assert.equal(h.calls.at(-1)[3].games[2].scheduledAt, '2026-01-06T03:00:00.000Z')
})

test('a game dragged to another day keeps its time of day', async () => {
  const h = harness(); h.setup(); await h.preview()
  let tree = h.render()
  tree.find((n) => n.type === 'SchedulePreviewCalendar').props.onMove(0, '2026-01-07')
  tree = h.render()
  tree.find((n) => n.type === 'Button' && nodes(n).includes('Save schedule')).props.onClick()
  await new Promise(setImmediate)
  assert.equal(h.calls.at(-1)[3].games[0].scheduledAt, '2026-01-07T01:00:00.000Z')
})

test('edited games are kept when regenerating and can be reverted', async () => {
  const h = harness(); h.setup(); await h.preview()
  let tree = h.render()
  assert.equal(tree.some((n) => n.type === 'Button' && nodes(n).includes('Regenerate other games')), false)
  tree.find((n) => n.type?.name === 'ScheduleDate' && n.props.id === 'schedule-game-date-0').props.onChange('2026-01-06')
  tree = h.render()
  assert.ok(tree.some((n) => n.type === 'Badge' && nodes(n).includes('Kept')))
  tree.find((n) => n.type === 'Button' && nodes(n).includes('Regenerate other games')).props.onClick()
  await new Promise(setImmediate)
  const [path, , , body] = h.calls.at(-1)
  assert.equal(path, 'seasons/s1/schedule/preview')
  assert.deepEqual(JSON.parse(JSON.stringify(body.pinned)), [{ divisionId: 'b', homeTeamId: 'B2', awayTeamId: 'away', round: 2, stage: 'preliminary', scheduledAt: '2026-01-06T01:00:00.000Z', venueId: 'court', durationMinutes: 60 }])
  tree = h.render()
  tree.find((n) => n.type === 'Button' && nodes(n).includes('Save schedule')).props.onClick()
  await new Promise(setImmediate)
  assert.equal('pinned' in h.calls.at(-1)[3], false)

  const fresh = harness(); fresh.setup(); await fresh.preview()
  tree = fresh.render()
  tree.find((n) => n.type?.name === 'ScheduleDate' && n.props.id === 'schedule-game-date-0').props.onChange('2026-01-06')
  tree = fresh.render()
  tree.find((n) => n.type === 'Button' && nodes(n).includes('Revert')).props.onClick()
  tree = fresh.render()
  assert.equal(tree.some((n) => n.type === 'Badge' && nodes(n).includes('Kept')), false)
  tree.find((n) => n.type === 'Button' && nodes(n).includes('Save schedule')).props.onClick()
  await new Promise(setImmediate)
  assert.equal(fresh.calls.at(-1)[3].games[0].scheduledAt, '2026-01-05T01:00:00.000Z')
})

test('settings send pacing, limits, blackout dates and team availability inside the date range', async () => {
  const h = harness(); h.setup()
  let tree = h.render()
  tree.find((n) => n.type === 'Select' && nodes(n).some((child) => child.props?.id === 'schedule-pace')).props.onValueChange('spread')
  tree = h.render()
  tree.find((n) => n.type === 'Input' && n.props.id === 'schedule-changeover').props.onChange({ target: { value: '10' } })
  tree.find((n) => n.type === 'Input' && n.props.id === 'schedule-max-per-day').props.onChange({ target: { value: '2' } })
  tree = h.render()
  tree.find((n) => n.type?.name === 'ScheduleDates' && n.props.id === 'schedule-blackout-dates').props.onChange(['2025-12-25', '2026-01-12'])
  tree = h.render()
  tree.find((n) => n.type === 'Button' && nodes(n).includes('Add team availability')).props.onClick()
  tree = h.render()
  tree.find((n) => n.type === 'Select' && nodes(n).some((child) => child.props?.id === 'schedule-team-0')).props.onValueChange('B1')
  tree = h.render()
  tree.find((n) => n.type?.name === 'ScheduleDates' && n.props.id === 'schedule-team-dates-0').props.onChange(['2026-01-05', '2026-03-01'])
  await h.preview()
  const availability = h.calls[0][3].availability
  assert.equal(availability.pace, 'spread')
  assert.equal(availability.changeoverMinutes, 10)
  assert.equal(availability.maxGamesPerTeamPerDay, 2)
  assert.deepEqual(Array.from(availability.blackoutDates), ['2026-01-12'])
  assert.deepEqual(JSON.parse(JSON.stringify(availability.teamUnavailability)), [{ teamId: 'B1', dates: ['2026-01-05'] }])
})

test('defaults to weekly pacing, one game per team per day and no changeover', async () => {
  const h = harness(); h.setup(); await h.preview()
  const { pace, maxGamesPerTeamPerDay, changeoverMinutes, blackoutDates, teamUnavailability } = h.calls[0][3].availability
  assert.deepEqual(JSON.parse(JSON.stringify({ pace, maxGamesPerTeamPerDay, changeoverMinutes, blackoutDates, teamUnavailability })), { pace: 'weekly', maxGamesPerTeamPerDay: 1, changeoverMinutes: 0, blackoutDates: [], teamUnavailability: [] })
})
