import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loginUrl, organizationPickerUrl, organizationReturnPath, returnDestination, shouldChooseOrganization, signInDestination } from '../lib/organization-navigation.ts'

const id = '11111111-1111-4111-8111-111111111111'
const origin = 'https://shotclock.test'

test('redirects only after the organization list has successfully loaded without a selection', () => {
  assert.equal(shouldChooseOrganization('success', 'idle', false), true)
  assert.equal(shouldChooseOrganization('success', 'idle', true), false)
  assert.equal(shouldChooseOrganization('pending', 'fetching', false), false)
  assert.equal(shouldChooseOrganization('success', 'fetching', false), false)
  assert.equal(shouldChooseOrganization('success', 'paused', false), false)
  assert.equal(shouldChooseOrganization('error', 'idle', false), false)
})

test('returns to the requested management page with its filters after selection', () => {
  const picker = new URL(organizationPickerUrl('/manage/teams?search=lions#roster'), 'https://shotclock.test')
  assert.equal(picker.pathname, '/organizations')
  assert.equal(organizationReturnPath(picker.searchParams.get('returnTo')), '/manage/teams?search=lions#roster')
})

test('invalid, external, token-bearing, looping and unknown routes fall back safely', () => {
  for (const value of [null, '', 'https://evil.test/manage/teams', '//evil.test/manage/teams', '/\\evil.test/manage/teams', '/login', '/manage/organizations', '/manage/../login',
    '/manage/teams/../games', '/manage/%2e%2e/account', '/manage/teams%2f..', '/manage/teams\n', '/manage/toString', '/manage/rosters/abc',
    '/scorekeeping/games/oops/clock', '/reset-password#token=secret', '/invitations/accept#token=secret',
    '/manage/games#token=secret', '/account?token=secret', '/api/auth/logout', '/loader-preview', 'javascript:alert(1)']) {
    assert.equal(organizationReturnPath(value), '/', String(value))
    assert.equal(loginUrl(value), '/login', String(value))
    assert.equal(signInDestination(value), '/organizations', String(value))
  }
})

test('sign-in and the picker preserve deep links with repeated filters and fragments', () => {
  for (const value of ['/?season=1#leaders', '/setup?step=venues#court', '/manage/officials', '/manage/teams?search=lions%20%26%20bears&team=a&team=b#roster',
    '/manage/games/generate?returnTo=/setup', `/manage/rosters/${id}?page=2#player`, '/scorekeeping', `/scorekeeping/games/${id}/clock#timer`]) {
    const login = new URL(loginUrl(value), origin)
    assert.equal(login.pathname, '/login')
    const picker = new URL(signInDestination(login.searchParams.get('returnTo'), login.hash), origin)
    assert.equal(picker.pathname, '/organizations')
    assert.equal(returnDestination(picker.searchParams.get('returnTo'))?.path, value)
  }
})

test('direct server redirects inherit the browser fragment, and account never requires an organization', () => {
  assert.equal(signInDestination('/account?tab=profile', '#email'), '/account?tab=profile#email')
  assert.equal(signInDestination('/account', '#token=secret'), '/account')
  assert.equal(signInDestination('/organizations?manage=1'), '/organizations?manage=1')
  assert.equal(signInDestination('/organizations?returnTo=//elsewhere.test'), '/organizations')
  const picker = organizationPickerUrl('/setup?step=teams#new')
  const login = new URL(loginUrl(picker), origin)
  assert.equal(signInDestination(login.searchParams.get('returnTo')), picker)
  assert.equal(returnDestination('/manage/games?day=1', '#result')?.path, '/manage/games?day=1#result')
})

test('returning to a roster needs its verified organization and staff management needs the owner', () => {
  const owner = { id: 'club', role: 'owner' }
  const admin = { id: 'club', role: 'admin' }
  const roster = `/manage/rosters/${id}?page=2#player`
  assert.equal(organizationReturnPath(roster, owner), '/')
  assert.equal(organizationReturnPath(roster, owner, 'another'), '/')
  assert.equal(organizationReturnPath(roster, admin, 'club'), roster)
  assert.equal(organizationReturnPath('/manage/staff?tab=pending', owner), '/manage/staff?tab=pending')
  assert.equal(organizationReturnPath('/manage/staff', admin), '/')
  assert.equal(organizationReturnPath('/manage/activity#log', admin), '/manage/activity#log')
  assert.equal(organizationReturnPath('/manage/consent?team=1', admin), '/manage/consent?team=1')
})

test('preserves links to the player statistics workspace', () => {
  assert.equal(organizationReturnPath('/manage/player-stats'), '/manage/player-stats')
})
