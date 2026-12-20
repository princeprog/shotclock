import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import ts from 'typescript'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryObserver } from '@tanstack/react-query'
import { makeQueryClient } from '../lib/query-client.ts'
import * as roles from '../lib/official-roles.ts'
import * as session from '../lib/client-session.ts'
import * as outbox from '../lib/live-outbox.ts'
import * as scoring from '../lib/live-scoring.ts'
import * as selection from '../lib/organization-selection.ts'
import * as navigation from '../lib/organization-navigation.ts'
import * as rateLimit from '../lib/rate-limit.ts'
import * as supportContact from '../lib/support-contact.ts'

const require = createRequire(import.meta.url)

// Run client boundaries with isolated browser state and a synthetic API.
function load(path, mocks, globals = {}) {
  const source = readFileSync(new URL('../' + path, import.meta.url), 'utf8')
  const compilerOptions = { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }
  const { outputText } = ts.transpileModule(source, { compilerOptions, fileName: path })
  const exports = {}
  const dependencies = { './organization-navigation.ts': navigation, './rate-limit.ts': rateLimit, '@/lib/rate-limit': rateLimit, ...mocks }
  vm.runInNewContext(outputText, { exports, require: (name) => dependencies[name] ?? require(name), ...globals })
  return exports
}

test('retired registration sends visitors to invitation instructions', async () => {
  const page = load('app/[auth-page]/page.tsx', {
    'next/navigation': { redirect: (url) => { throw new Error(url) } },
    '@/components/auth-layout': {}, '@/components/login-form': {},
  })
  await assert.rejects(page.default({ params: Promise.resolve({ 'auth-page': 'register' }) }), { message: '/login?inviteOnly=1' })
})

test('request access links use only a configured mailbox and otherwise give invitation instructions', () => {
  const { AppProviders, AccessLink } = load('components/app-providers.tsx', {
    '@/lib/client-session': session, '@/lib/league-cache': {}, '@/lib/query-client': { makeQueryClient },
    '@/lib/store': { makeStore: () => ({ getState: () => ({}), subscribe: () => () => {} }) },
    '@/lib/support-contact': supportContact,
  })
  const render = (accessEmail, support) => renderToStaticMarkup(createElement(AppProviders, { accessEmail, support }, createElement(AccessLink, { support: !!support })))
  for (const address of [undefined, '', 'invalid?bcc=other@example.org']) {
    assert.doesNotMatch(render(address), /mailto:/)
    assert.match(render(address), /invitation/)
  }
  assert.match(render('help@example.org'), /mailto:help@example.org\?subject=Shotclock%20access%20request/)
  // Support links prefer the dedicated support mailbox and fall back to the access mailbox.
  const support = supportContact.supportContact({ SUPPORT_EMAIL: 'support@example.org' })
  assert.match(render('help@example.org', support), /mailto:support@example.org\?subject=Shotclock%20account%20support/)
  assert.match(render('help@example.org', { email: '', phone: '', hours: '' }), /mailto:help@example.org\?subject=Shotclock%20account%20support/)
})

test('focus and restored sessions recheck only active access queries', async () => {
  const client = makeQueryClient()
  const calls = []
  const paths = ['organizations', 'scorekeeping/games', 'games/a/live', 'games/a/live/events', 'leagues/b/seasons']
  const cleanup = paths.map((path) => {
    const queryKey = ['league', path]
    client.setQueryData(queryKey, {})
    return new QueryObserver(client, { queryKey, queryFn: async () => { calls.push(path); return {} }, refetchOnMount: false }).subscribe(() => {})
  })
  for (const enabled of [true, false]) {
    const queryKey = ['privacy', 'acceptance', enabled ? 'pending' : 'accepted']
    cleanup.push(new QueryObserver(client, {
      queryKey, enabled, initialData: {}, refetchOnMount: false,
      queryFn: async () => { calls.push(queryKey[2]); return {} },
    }).subscribe(() => {}))
  }
  await session.recheckAccess(client)
  assert.deepEqual(calls, [...paths.slice(0, 3), 'pending'])
  cleanup.forEach((unsubscribe) => unsubscribe())
  client.clear()
})

test('only the matching account can replay a shared tablet queue and denied writes preserve it', async () => {
  for (const status of [403, 404]) {
    const client = makeQueryClient()
    const redirects = []
    const requests = []
    const gameId = 'game'
    const path = 'games/game/live'
    const values = new Map()
    const storage = { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) }
    const queued = [{ type: 'void', eventId: 'one' }, { type: 'void', eventId: 'two' }]
    const userId = 'alice'
    scoring.saveOutbox(gameId, userId, queued, storage)
    const { leagueRequest } = load('lib/league-client.ts', {
      '@/lib/client-session': session, '@/lib/league-cache': {}, '@/lib/live-outbox': outbox, '@/lib/organization-selection': selection,
    }, {
      window: { location: { replace: (url) => redirects.push(url) } },
      fetch: async (url) => {
        requests.push(url)
        return Response.json(status === 403 ? { code: 'ORGANIZATION_SUSPENDED' } : {}, { status })
      },
    })
    const states = []
    const { useLiveOutbox: runOutbox } = load('lib/use-live-outbox.ts', {
      react: {
        useSyncExternalStore: () => true,
        useState: (value) => [typeof value === 'function' ? value() : value, (next) => states.push(next)],
        useEffect: (effect) => effect(), useCallback: (fn) => fn, useRef: (current) => ({ current }),
      },
      sonner: { toast: { error: assert.fail } },
      '@/lib/live-request': { liveRequest: (path, client, user, method, body) => leagueRequest(path, client, method, body) },
      '@/lib/live-scoring': { ...scoring, legacyOutboxCount: (game) => scoring.legacyOutboxCount(game, storage), readOutbox: (game, user) => scoring.readOutbox(game, user, storage), saveOutbox: assert.fail },
      '@/lib/live-outbox': outbox,
    })
    // Bob claims the same device. Neither Alice's queue nor an old game-only queue may replay.
    storage.setItem('shotclock:live-outbox:game', JSON.stringify(queued))
    const claimed = { version: 1, gameId, status: 'live', scorer: { userId: 'bob', deviceId: 'device' } }
    client.setQueryData(['league', path, 'bob'], claimed)
    const bob = runOutbox({ gameId, userId: 'bob', device: 'device', client, enabled: true })
    assert.deepEqual(bob.outbox, [])
    assert.equal(bob.legacyCount, 2)
    // Even a stale enabled flag cannot send Alice's queue while the snapshot identifies Bob.
    client.setQueryData(['league', path, userId], claimed)
    runOutbox({ gameId, userId, device: 'device', client, enabled: true })
    assert.deepEqual(requests, [])
    client.setQueryData(['league', path, userId], { ...claimed, scorer: { userId, deviceId: 'device' } })
    client.setQueryData(['league', path + '/events'], [])
    runOutbox({ gameId, userId, device: 'device', client, enabled: true })
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(requests, ['/api/league/games/game/live/events/one/void'])
    assert.deepEqual(redirects, ['/scorekeeping?access=changed'])
    assert.equal(client.getQueryCache().getAll().length, 0)
    assert.ok(states.includes(true))
    assert.deepEqual(scoring.readOutbox(gameId, userId, storage), queued)
  }
})

test('an authenticated invitation can retry once after refresh and never retries a refusal', async () => {
  const paths = []
  const { withSession } = load('lib/client-session.ts', {}, {
    navigator: { locks: { request: async (key, run) => { assert.equal(key, 'shotclock-refresh'); return run() } } },
    fetch: async (path) => {
      paths.push(path)
      return new Response('{}', { status: path === '/api/auth/me' ? 401 : 200 })
    },
  })
  const client = makeQueryClient()
  let attempts = 0
  const result = await withSession(client, async () => Response.json({}, { status: ++attempts === 1 ? 401 : 200 }))
  assert.equal(attempts, 2)
  assert.equal(result.status, 200)
  assert.equal((await withSession(client, async () => Response.json({}, { status: 403 }))).status, 403)
  assert.deepEqual(paths, ['/api/auth/me', '/api/auth/refresh'])
  client.clear()
})

test('expired sessions return to the current protected URL, but throttling never redirects or drops edits', async () => {
  for (const status of [401, 429]) {
    const client = makeQueryClient()
    client.setQueryData(['league', 'organizations'], [{ id: 'a' }])
    const redirects = []
    const location = { pathname: '/manage/teams', search: '?search=Lions', hash: '#roster', replace: url => redirects.push(url) }
    const { withSession } = load('lib/client-session.ts', {}, {
      navigator: { locks: { request: (_key, run) => run() } },
      window: { location },
      fetch: async path => new Response(null, { status: path.endsWith('/me') ? 401 : status, headers: { 'Retry-After': '9' } }),
    })
    const request = withSession(client, async () => new Response(null, { status: 401 }))
    if (status === 401) {
      assert.equal((await request).status, 401)
      assert.equal(redirects.length, 1)
      const target = new URL(redirects[0], 'https://shotclock.test')
      assert.equal(target.pathname, '/login')
      assert.equal(target.searchParams.get('returnTo'), '/manage/teams?search=Lions#roster')
      assert.equal(client.getQueryData(['league', 'organizations']), undefined)
    } else {
      await assert.rejects(request, { status: 429, retryAfterSeconds: 9, message: 'Too many requests. Please try again in 9 seconds.' })
      assert.deepEqual(redirects, [])
      assert.ok(client.getQueryData(['league', 'organizations']))
    }
    client.clear()
  }
})

test('roster throttling preserves the draft and cache, without retrying the write or calling success handlers', async () => {
  const client = makeQueryClient()
  client.setQueryData(['league', 'season-teams/t/roster'], [{ id: 'existing' }])
  const body = { playerId: 'new', jerseyNumber: 8 }
  const calls = []
  const { leagueRequest } = load('lib/league-client.ts', {
    '@/lib/client-session': session, '@/lib/league-cache': { applyLeagueMutation: assert.fail },
    '@/lib/live-outbox': outbox, '@/lib/organization-selection': selection,
  }, {
    window: { location: { replace: assert.fail } },
    fetch: async (_url, request) => {
      calls.push(JSON.parse(request.body))
      return Response.json({ error: 'Service unavailable' }, { status: 429, headers: { 'Retry-After': '1' } })
    },
  })
  await assert.rejects(leagueRequest('season-teams/t/roster', client, 'POST', body, { onResponse: assert.fail }),
    { status: 429, retryAfterSeconds: 1, message: 'Too many requests. Please try again in 1 second.' })
  assert.deepEqual(calls, [body])
  assert.deepEqual(client.getQueryData(['league', 'season-teams/t/roster']), [{ id: 'existing' }])
  client.clear()
})

const legalLinks = load('components/legal-links.tsx', {
  'next/link': { default: 'a' }, '@/lib/league-website': { websiteUrl: () => 'https://shotclock.test' },
})

test('a throttled sign-in shows the remaining wait without resetting the form or navigating away', async () => {
  const updates = []
  const form = { reset: assert.fail }
  const { LoginForm } = load('components/login-form.tsx', {
    react: { useSyncExternalStore: () => '', useState: initial => [initial, value => updates.push(value)] },
    'next/link': { default: 'a' }, 'next/navigation': { useRouter: () => ({ replace: assert.fail }) },
    '@tanstack/react-query': { useQueryClient: () => ({ clear: assert.fail }) },
    '@/components/legal-links': legalLinks,
    '@/components/app-providers': { AccessLink: () => null },
    '@/components/ui/button': { Button: 'button' }, '@/components/ui/input': { Input: 'input' },
    '@/components/ui/field': { Field: 'div', FieldGroup: 'div', FieldLabel: 'label', FieldDescription: 'p', FieldError: 'p' },
    '@/lib/store-hooks': { useAppDispatch: () => assert.fail },
    '@/lib/league-cache': {}, '@/lib/organization-selection': selection, '@/lib/pending-invitation': {}, '@/lib/ui-slice': {},
  }, {
    FormData: class { constructor(element) { assert.equal(element, form) } get() { return 'example' } },
    fetch: async () => new Response(null, { status: 429, headers: { 'Retry-After': '17' } }),
  })
  await LoginForm({}).props.onSubmit({ preventDefault() {}, currentTarget: form })
  assert.deepEqual(updates, [true, '', 'Too many requests. Please try again in 17 seconds.', false])
})

test('the invitation screen binds account creation to the invited email and gates existing accounts', async () => {
  let data = { type: 'onboarding', email: 'invited@example.org', organizationName: 'Club', status: 'pending', accountExists: false }
  const accepted = []
  let submit
  const runtime = require('react/jsx-runtime')
  const { InvitationAccept } = load('components/invitation-accept.tsx', {
    react: { ...require('react'), useSyncExternalStore: () => true },
    'react/jsx-runtime': { ...runtime, jsxs(type, props, key) {
      if (type === 'form') submit = props.onSubmit
      return runtime.jsxs(type, props, key)
    } },
    'next/link': { default: 'a' }, 'next/navigation': { useRouter: () => ({ replace: (path) => accepted.push(path), refresh() {} }) },
    '@tanstack/react-query': { useQuery: () => ({ isSuccess: true, data }), useQueryClient: () => ({ clear() {} }) },
    '@/components/app-providers': { AccessLink: () => null },
    '@/components/legal-links': legalLinks,
    '@/components/ui/alert': { Alert: 'div', AlertTitle: 'h2', AlertDescription: 'p' },
    '@/components/ui/button': { Button: ({ children }) => createElement('button', {}, children) },
    '@/components/ui/field': { Field: 'div', FieldDescription: 'p', FieldLabel: 'label' },
    '@/components/ui/input': { Input: 'input' }, '@/components/ui/skeleton': {},
    '@/components/session-actions': { useSignOut: () => ({}) },
    '@/lib/client-session': session, '@/lib/league-cache': {},
    '@/lib/organization-selection': { ...selection, saveOrganizationSelection: (id) => accepted.push(id) },
    '@/lib/official-roles': roles, '@/lib/pending-invitation': { clearPendingInvitation() {} },
    '@/lib/session-freshness': { markWorkspaceFresh() {} },
    '@/lib/ui-slice': { resetUi: () => 'reset', selectOrganization: (id) => 'select-' + id },
    '@/lib/store-hooks': { useAppDispatch: () => (action) => accepted.push(action) },
  }, {
    URLSearchParams, FormData, window: { location: { hash: '#token=example' } },
    fetch: async (path) => {
      accepted.push(path)
      return Response.json({ type: data.type, role: data.role, organizationId: 'club' })
    },
  })
  const render = (signedInEmail = null) => renderToStaticMarkup(createElement(InvitationAccept, { signedInEmail, restoring: false }))
  const signup = render()
  assert.match(signup, /Set up Club/)
  assert.match(signup, /Legal and privacy/)
  assert.match(signup, /readOnly=""/i)
  assert.match(signup, /autocomplete="new-password"/i)
  assert.doesNotMatch(signup, /name="email"|#token=/)
  data = { ...data, type: 'transfer', accountExists: true }
  assert.match(render(), /Sign in to accept/)
  assert.match(render('wrong@example.org'), /Sign out and continue/)
  assert.doesNotMatch(render('wrong@example.org'), /Accept invitation/)
  assert.match(render(data.email), /Take ownership of Club/)
  assert.match(render(data.email), /Accept invitation/)
  data = { ...data, type: 'scorekeeper', leagueName: 'League' }
  assert.match(render(data.email), /Scorekeeper for League/)
  data = { ...data, role: 'statistician' }
  assert.match(render(data.email), /Statistician for League/)
  data = { ...data, role: 'timekeeper' }
  assert.match(render(data.email), /Timekeeper for League/)
  assert.doesNotMatch(render(data.email), /record player stats/i)
  data = { ...data, type: 'staff', role: 'admin', accountExists: false }
  assert.match(render(), /Join Club as an admin/)
  assert.match(render(), /Create account and accept/)
  assert.doesNotMatch(render(), /ownership|as its owner|Set up Club|Timekeeper|for League/)
  data = { ...data, accountExists: true }
  assert.match(render(), /Sign in to accept/)
  assert.match(render('wrong@example.org'), /Sign out and continue/)
  assert.doesNotMatch(render('wrong@example.org'), /Accept invitation/)
  assert.match(render(data.email), /Accept invitation/)
  await submit({ preventDefault() {} })
  assert.deepEqual(accepted, ['/api/invitations/accept', 'reset', 'club', 'select-club', '/'])
  for (const type of ['staff', 'scorekeeper']) {
    for (const status of ['suspended', 'accepted', 'revoked', 'expired']) {
      data = { ...data, type, status }
      assert.doesNotMatch(render(data.email), /Accept invitation|Create account and accept/)
    }
  }
})
