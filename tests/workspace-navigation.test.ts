import assert from 'node:assert/strict'
import test from 'node:test'
import { isManagementSection, workspaceTitle } from '../lib/workspace-navigation.ts'

test('the persistent header follows workspace routes including nested pages', () => {
  for (const [path, title] of Object.entries({
    '/': 'Overview',
    '/account': 'Account',
    '/setup': 'Setup',
    '/manage/leagues': 'Leagues',
    '/manage/seasons': 'Seasons',
    '/manage/divisions': 'Divisions',
    '/manage/teams': 'Teams & rosters',
    '/manage/venues': 'Venues',
    '/manage/officials': 'Game officials',
    '/manage/staff': 'Staff',
    '/manage/activity': 'Activity',
    '/manage/consent': 'Player consent',
    '/manage/games': 'Games',
    '/manage/player-stats': 'Player statistics',
    '/manage/standings': 'Standings',
    '/manage/games/generate': 'Generate schedule',
    '/manage/rosters/11111111-1111-4111-8111-111111111111': 'Team roster',
  })) assert.equal(workspaceTitle(path), title)
})

test('only actual management sections can render a league workspace', () => {
  assert.equal(isManagementSection('teams'), true)
  for (const section of ['dashboard', 'account', 'organizations', 'toString', '__proto__', '']) {
    assert.equal(isManagementSection(section), false)
  }
})
