import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import vm from 'node:vm'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query')
const organization = { id: 'club', name: 'City Club', role: 'owner', capabilities: { manageStaff: true } }
const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } })
const requests = []
const workspace = { organizations: {}, organization }
const modules = new Map([
  ['next/navigation', { usePathname: () => workspace.pathname ?? '/manage/activity' }],
  ['@/hooks/use-mobile', { useIsMobile: () => false }],
  ['@/components/session-actions', { useSignOut: () => ({}) }],
  ['@/components/shotclock-logo', { ShotclockLogo: () => null }],
  ['@/lib/use-organization-setup', { useOrganizationSetup: () => ({ view: workspace.setup }) }],
  ['@/components/workspace-context', { useWorkspace: () => workspace }],
  ['@/lib/league-client', { leagueRequest: async (path, queryClient, method, body) => {
    assert.equal(queryClient, client)
    requests.push({ path, method, body })
    return { deliveryStatus: 'pending' }
  } }],
])

// Render the real workspace and controls against a local query cache and a synthetic gateway.
function load(name) {
  if (modules.has(name)) return modules.get(name)
  if (!name.startsWith('@/')) return require(name)
  const file = name.slice(2) + (name.startsWith('@/lib/') ? '.ts' : '.tsx')
  const source = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  })
  const exports = {}
  vm.runInNewContext(outputText, { exports, require: load, URLSearchParams })
  modules.set(name, exports)
  return exports
}

function render(name, role = 'owner', manageStaff = role === 'owner') {
  workspace.organization = { ...organization, role, capabilities: { manageStaff } }
  return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(load('@/app/(workspace)/manage/' + name + '/page').default)))
}

test.beforeEach(() => {
  client.clear()
  requests.length = 0
  workspace.organizations = {}
  workspace.pathname = undefined
  workspace.setup = undefined
})

test('sidebar groups destinations and identifies the current section on nested pages', () => {
  const { SidebarProvider } = load('@/components/ui/sidebar')
  const { AppSidebar } = load('@/components/app-sidebar')
  workspace.organization = organization
  workspace.setup = { active: true, done: 3, total: 8 }
  for (const [path, parent] of [['/manage/rosters/team', 'Teams &amp; rosters'], ['/manage/games/generate', 'Games']]) {
    workspace.pathname = path
    const html = renderToStaticMarkup(createElement(SidebarProvider, {}, createElement(AppSidebar, { user: { email: 'owner@example.org' } })))
    assert.ok(html.includes('<nav aria-label="Organizer"'))
    assert.ok(html.includes('href="/manage/player-stats"'))
    assert.ok(html.includes('href="/organizations?manage=1"'))
    assert.ok(html.includes('href="/scorekeeping"'))
    assert.ok(html.includes('3 of 8'))
    assert.equal(html.match(/aria-current="/g)?.length, 1)
    assert.ok(html.includes('aria-label="' + parent + '" aria-current="location"'))
  }
})

test('sidebar links include consent and activity for both roles and staff only for an authorized owner', () => {
  const { SidebarProvider } = load('@/components/ui/sidebar')
  const { AppSidebar } = load('@/components/app-sidebar')
  function sidebar(role, manageStaff) {
    workspace.organization = { ...organization, role, capabilities: { manageStaff } }
    return renderToStaticMarkup(createElement(SidebarProvider, {}, createElement(AppSidebar, { user: { email: 'user@example.org' } })))
  }
  const owner = sidebar('owner', true)
  const admin = sidebar('admin', false)
  for (const page of [owner, admin]) {
    assert.match(page, /href="\/manage\/consent"/)
    assert.match(page, /aria-label="Player consent"/)
    assert.match(page, /href="\/manage\/activity"/)
    assert.match(page, /aria-label="Activity" aria-current="page"/)
  }
  assert.match(owner, /href="\/manage\/staff"/)
  assert.doesNotMatch(admin, /href="\/manage\/staff"/)
  assert.doesNotMatch(sidebar('owner', false), /href="\/manage\/staff"/)
})

test('only the owner can mount staff controls or read cached staff data, even on a direct visit', () => {
  const { staffQuery } = load('@/lib/organization-management')
  const query = staffQuery(client, organization.id)
  client.setQueryData(query.queryKey, {
    members: [{ id: 'member', userId: 'user', name: 'Taylor', email: 'admin@example.org', createdAt: '2026-12-01' }],
    invitations: [{ id: 'invite', email: 'invitee@example.org', status: 'expired', deliveryStatus: 'failed', createdAt: '2026-11-01', expiresAt: '2026-11-08' }],
  })
  const denied = render('staff', 'admin')
  assert.match(denied, /organization owner/)
  assert.doesNotMatch(denied, /example.org|Invite admin|Revoke|Remove access/)
  assert.doesNotMatch(render('staff', 'owner', false), /example.org|Invite admin/)
  assert.doesNotMatch(render('staff', 'admin', true), /example.org|Invite admin/)
  const owner = render('staff')
  assert.match(owner, /type="email"/)
  assert.match(owner, /required=""/)
  for (const label of ['City Club', 'Invite admin', 'Taylor', 'admin@example.org', 'Remove access', 'invitee@example.org', 'Expired', 'Delivery failed', 'Resend', 'Revoke']) {
    assert.ok(owner.includes(label), label)
  }
})

test('staff loading, empty and organization errors do not imply existing access', () => {
  assert.match(render('staff'), /Loading staff/)
  const { staffQuery } = load('@/lib/organization-management')
  client.setQueryData(staffQuery(client, organization.id).queryKey, { members: [], invitations: [] })
  assert.match(render('staff'), /No staff yet/)
  workspace.organizations = { isError: true, error: new Error('Unavailable') }
  const unavailable = render('staff')
  assert.match(unavailable, /Try again/)
  assert.doesNotMatch(unavailable, /Invite admin/)
})

test('staff requests scope invitations to the selected organization and rotate by invitation ID', async () => {
  const { staffQuery, sendStaffInvitation } = load('@/lib/organization-management')
  await client.fetchQuery(staffQuery(client, 'club'))
  const result = await sendStaffInvitation(client, 'club', { email: 'new@example.org' })
  assert.equal(result.deliveryStatus, 'pending')
  await sendStaffInvitation(client, 'club', { invitationId: 'invite', email: 'new@example.org' })
  assert.deepEqual(JSON.parse(JSON.stringify(requests)), [
    { path: 'organizations/club/staff', method: 'GET' },
    { path: 'organizations/club/staff/invitations', method: 'POST', body: { email: 'new@example.org' } },
    { path: 'organizations/club/staff/invitations/invite/resend', method: 'POST', body: {} },
  ])
  assert.equal(client.getQueryState(staffQuery(client, 'club').queryKey).isInvalidated, true)
})

test('revoking an invitation and removing an admin use different resources and refresh the staff list', async () => {
  const { staffQuery, removeStaffAccess } = load('@/lib/organization-management')
  const key = staffQuery(client, 'club').queryKey
  for (const kind of ['invitation', 'member']) {
    client.setQueryData(key, { members: [], invitations: [] })
    await removeStaffAccess(client, 'club', { kind, id: 'entry', email: 'staff@example.org' })
    assert.equal(client.getQueryState(key).isInvalidated, true)
  }
  assert.deepEqual(requests, [
    { path: 'organizations/club/staff/invitations/entry', method: 'DELETE', body: undefined },
    { path: 'organizations/club/staff/entry', method: 'DELETE', body: undefined },
  ])
})

test('owners and admins can review activity with and without a named user or record', () => {
  const { activityQuery } = load('@/lib/organization-management')
  const key = activityQuery(client, 'club', 1, 20).queryKey
  client.setQueryData(key, {
    total: 21, page: 1, pageSize: 20,
    items: [
      { id: 'one', action: 'game.reopened', actorName: 'Sam Lee', recordId: 'game-32', createdAt: '2026-11-06T08:35:00Z' },
      { id: 'two', action: 'staff.resent', actorName: null, recordId: null, createdAt: '2026-11-01T02:35:00Z' },
    ],
  })
  for (const role of ['owner', 'admin']) {
    const page = render('activity', role)
    for (const label of ['City Club', 'Game reopened', 'Sam Lee', 'game-32', 'Staff invitation resent', 'Unknown user', 'Page 1 of 2', 'Next page']) {
      assert.ok(page.includes(label), label)
    }
    assert.equal(page.match(/Record ID/g)?.length, 1)
    assert.doesNotMatch(page, /Invite admin|Remove access/)
  }
  client.setQueryData(key, { total: 0, page: 1, pageSize: 20, items: [] })
  assert.match(render('activity', 'admin'), /No activity yet/)
})

test('activity pages use separate cache entries and staff changes refresh only the current organization', async () => {
  const { activityQuery, sendStaffInvitation } = load('@/lib/organization-management')
  const first = activityQuery(client, 'club', 1, 20)
  const second = activityQuery(client, 'club', 2, 20)
  const other = activityQuery(client, 'other', 1, 20)
  await client.fetchQuery(first)
  await client.fetchQuery(second)
  await client.fetchQuery(other)
  assert.deepEqual(requests.map(({ path }) => path), [
    'organizations/club/activity?page=1&pageSize=20',
    'organizations/club/activity?page=2&pageSize=20',
    'organizations/other/activity?page=1&pageSize=20',
  ])
  assert.notDeepEqual(first.queryKey, second.queryKey)
  assert.notDeepEqual(first.queryKey, activityQuery(client, 'club', 1, 10).queryKey)
  await sendStaffInvitation(client, 'club', { email: 'new@example.org' })
  for (const query of [first, second]) assert.equal(client.getQueryState(query.queryKey).isInvalidated, true)
  assert.equal(client.getQueryState(other.queryKey).isInvalidated, false)
})
