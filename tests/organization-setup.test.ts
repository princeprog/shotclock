import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isSetupStep, nextSetupStep, setupStepAfter, setupStepKeys, setupStepSummary, setupView, type OrganizationSetupData, type SetupStepKey } from '../lib/organization-setup.ts'

function setup(done: SetupStepKey[] = [], unlocked: SetupStepKey[] = ['organization', 'league'], overrides: Partial<OrganizationSetupData> = {}): OrganizationSetupData {
  return {
    organization: { id: 'org', name: 'Lakeside Hoops' },
    state: { startedAt: null, dismissedAt: null, completedAt: null },
    league: null, season: null, venues: 0, officials: 0, games: 0, divisions: [],
    steps: setupStepKeys.map((key) => ({ key, done: done.includes(key), unlocked: unlocked.includes(key) || done.includes(key) })),
    ...overrides,
  }
}

test('a new organization starts on the organization step with later steps locked', () => {
  const view = setupView(setup())
  assert.equal(view.next, 'organization')
  assert.deepEqual(view.steps.map((step) => step.status), ['current', 'upcoming', 'locked', 'locked', 'locked', 'locked', 'locked', 'locked'])
  assert.equal(view.done, 0)
  assert.equal(view.total, 8)
  assert.equal(view.active, true)
})

test('setup resumes on the first open step that can be started', () => {
  assert.equal(nextSetupStep(setup(['organization', 'league', 'season'], ['venues', 'teams', 'officials'])), 'venues')
  assert.equal(nextSetupStep(setup([...setupStepKeys])), null)
})

test('skipping moves past done and locked steps and ends instead of returning to skipped ones', () => {
  const data = setup(['organization', 'league', 'season', 'divisions'], ['venues', 'teams', 'officials'])
  const visited: SetupStepKey[] = []
  for (let step = nextSetupStep(data); step; step = setupStepAfter(data, step)) {
    assert.ok(!visited.includes(step), `${step} came around again`)
    visited.push(step)
  }
  assert.deepEqual(visited, ['venues', 'teams', 'officials'])
  assert.equal(setupStepAfter(setup(['organization', 'league'], ['season', 'venues', 'officials']), 'league'), 'season')
})

test('finished steps summarize what was created', () => {
  const data = setup([...setupStepKeys], [], {
    league: { id: 'l', name: 'Metro League', timeZone: 'Asia/Manila' }, season: { id: 's', name: 'Summer 2027', status: 'draft' },
    venues: 1, officials: 3, games: 28, divisions: [{ id: 'd', name: 'Open', teams: 6, scheduled: true }, { id: 'e', name: 'Seniors', teams: 2, scheduled: true }],
  })
  assert.deepEqual(setupStepKeys.map((key) => setupStepSummary(key, data)), ['Lakeside Hoops', 'Metro League', 'Summer 2027', '2 divisions', '1 venue', '8 teams registered', '28 games scheduled', '3 officials invited'])
  assert.equal(setupStepSummary('schedule', { ...data, games: 0 }), 'Schedule saved')
  const view = setupView(data)
  assert.equal(view.ready, true)
  assert.equal(view.next, null)
  assert.equal(view.steps[4].summary, '1 venue')
})

test('skipping or completing setup hides it', () => {
  assert.deepEqual(pick(setupView(setup([], [], { state: { startedAt: null, dismissedAt: '2027-01-01T00:00:00Z', completedAt: null } }))), { active: false, dismissed: true, completed: false })
  assert.deepEqual(pick(setupView(setup([], [], { state: { startedAt: null, dismissedAt: '2027-01-01T00:00:00Z', completedAt: '2027-01-02T00:00:00Z' } }))), { active: false, dismissed: false, completed: true })
})

test('only known step names are accepted from the address bar', () => {
  assert.equal(isSetupStep('venues'), true)
  assert.equal(isSetupStep('finish'), false)
  assert.equal(isSetupStep('__proto__'), false)
  assert.equal(isSetupStep(null), false)
})

function pick(view: ReturnType<typeof setupView>) {
  return { active: view.active, dismissed: view.dismissed, completed: view.completed }
}
