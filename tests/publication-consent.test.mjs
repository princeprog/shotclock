import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query')
const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } })
const workspace = { organizations: {}, leagues: {}, seasons: {}, league: { name: 'Open league', time_zone: 'Asia/Manila' }, season: { id: 'cup', name: 'Cup' } }
const calls = []
const modules = new Map([
  ['@/components/workspace-context', { useWorkspace: () => workspace }],
  ['@/lib/league-client', { leagueRequest: (path, queryClient, method, body) => {
    assert.equal(queryClient, client)
    calls.push({ path, method, body })
    return Promise.resolve({})
  } }],
])

function load(name) {
  if (modules.has(name)) return modules.get(name)
  if (!name.startsWith('@/')) return require(name)
  const file = name.slice(2) + (name.startsWith('@/lib/') ? '.ts' : '.tsx')
  const source = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  })
  const exports = {}
  runInNewContext(outputText, { exports, require: load, URLSearchParams })
  modules.set(name, exports)
  return exports
}

const { consentQuery, consentStatus, recordData, saveConsent, withdrawConsent } = load('@/lib/publication-consent')
const player = { name: 'Sample player', team: 'Rays', playerId: 'p1', needsGuardian: true, consentId: null }
const today = '2026-11-05'
const now = Date.parse(today)

function render(role) {
  workspace.organization = { id: 'org', role, suspended_at: null }
  return renderToStaticMarkup(createElement(QueryClientProvider, { client },
    createElement(load('@/app/(workspace)/manage/consent/page').default)))
}

test('only organization managers see records for the current season', () => {
  const query = consentQuery(client, 'cup')
  assert.equal(query.gcTime, 0)
  client.setQueryData(query.queryKey, { today, players: [
    player, { ...player, playerId: 'p2', name: 'Second player', consentId: 'grant', approvedFields: ['name', 'stats'], expiresAt: '2099-01-01T00:00:00Z' },
    { ...player, playerId: 'p3', consentId: 'files', approvedFields: ['name', 'stats'], allowDownloads: true, expiresAt: '2099-01-01T00:00:00Z' },
    { ...player, playerId: 'p4', consentId: 'old', approvedFields: ['name', 'stats'], allowDownloads: true, withdrawnAt: today, expiresAt: '2099-01-01T00:00:00Z' },
  ] })
  assert.doesNotMatch(render('scorekeeper'), /Sample player|Record consent/)
  for (const role of ['owner', 'admin']) {
    const html = render(role)
    assert.equal(html.match(/Shareable reports allowed/g)?.length, 1)
    assert.match(html, /Shareable reports off/)
    for (const label of ['Sample player', 'Guardian required', 'No consent', 'Record consent', 'Active', 'Game statistics', 'Withdraw']) {
      assert.ok(html.includes(label), label)
    }
  }
  workspace.season = { id: 'other', name: 'Other' }
  assert.doesNotMatch(render('admin'), /Sample player|Record consent/)
  client.setQueryData(consentQuery(client, 'other').queryKey, { today, players: [] })
  assert.match(render('owner'), /No eligible players/)
  client.clear()
})

test('a dated permission requires approved fields, authority and a future league-local expiration', async () => {
  const form = new FormData()
  form.set('consentDate', today)
  form.set('evidenceReference', '  REF-001 ')
  form.set('expiry', '2026-12-01T18:00')
  form.set('authority', 'adult')
  const submit = () => recordData(player, form, 'Asia/Manila', now)
  assert.throws(submit, /approved field/)
  form.append('approvedFields', 'stats')
  form.append('approvedFields', 'name')
  assert.throws(submit, /guardian/)
  form.set('authority', 'guardian')
  const body = submit()
  assert.deepEqual(JSON.parse(JSON.stringify(body)), {
    playerId: 'p1', approvedFields: ['stats', 'name'], consentDate: today, authority: 'guardian',
    allowDownloads: false, evidenceReference: 'REF-001', expiresAt: '2026-12-01T10:00:00.000Z',
  })
  form.set('expiry', '2025-01-01T18:00')
  assert.throws(submit, /future expiry/)
  form.set('expiry', '2026-11-01T01:30')
  assert.throws(() => recordData(player, form, 'America/New_York', Date.parse('2026-10-01')), /unambiguous/)
  await saveConsent(client, 'cup', body)
  await withdrawConsent(client, 'grant')
  assert.deepEqual(calls, [
    { path: 'seasons/cup/consents', method: 'POST', body },
    { path: 'consents/grant', method: 'DELETE', body: undefined },
  ])
})

test('report opt-in needs explicit permission alongside name, statistics and valid authority', () => {
  const form = new FormData()
  form.set('consentDate', today)
  form.set('evidenceReference', 'REF-002')
  form.set('expiry', '2026-12-01T18:00')
  form.set('authority', 'guardian')
  form.set('allowDownloads', 'true')
  const submit = () => recordData(player, form, 'Asia/Manila', now)
  form.set('approvedFields', 'name')
  assert.throws(submit, /name and game statistics/)
  form.set('approvedFields', 'stats')
  assert.throws(submit, /name and game statistics/)
  form.append('approvedFields', 'name')
  assert.equal(submit().allowDownloads, true)
  form.set('authority', 'adult')
  assert.throws(submit, /guardian/)
  assert.equal(recordData({ ...player, needsGuardian: false }, form, 'Asia/Manila', now).allowDownloads, true)
  form.delete('allowDownloads')
  assert.equal(recordData({ ...player, needsGuardian: false, allowDownloads: true }, form, 'Asia/Manila', now).allowDownloads, false)
})

test('the expiry boundary and withdrawal both remove active status', () => {
  const grant = { ...player, consentId: 'g', expiresAt: new Date(now).toISOString() }
  assert.equal(consentStatus(player, now), 'No consent')
  assert.equal(consentStatus(grant, now - 1), 'Active')
  assert.equal(consentStatus(grant, now), 'Expired')
  assert.equal(consentStatus({ ...grant, withdrawnAt: today }, now - 1), 'Withdrawn')
})
