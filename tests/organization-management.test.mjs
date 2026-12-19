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
