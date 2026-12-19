import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import ts from 'typescript'
import * as rateLimit from '../lib/rate-limit.ts'

const require = createRequire(import.meta.url)
const { NextRequest } = require('next/server')

// Loads a TypeScript module in-process so the gateway runs without a dev server.
function load(file, mocks = {}) {
  const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const loaded = { exports: {} }
  vm.runInThisContext(`(function (exports, require, module, process) {${compiled}\n})`)(loaded.exports, (name) => name in mocks ? mocks[name] : require(name), loaded, process)
  return loaded.exports
}

async function gateway() {
  const calls = []
  const server = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    calls.push({ method: req.method, path: req.url, authorization: req.headers.authorization, body: body ? JSON.parse(body) : undefined })
    res.setHeader('content-type', 'application/json')
    if (req.url === '/auth/refresh' && JSON.parse(body).refreshToken === 'throttled') {
      res.writeHead(429, { 'Retry-After': '13' })
      res.end(JSON.stringify({ message: 'internal detail' }))
    }
    else if (req.url === '/auth/login' || req.url === '/auth/refresh') res.end(JSON.stringify({ accessToken: 'private-access', refreshToken: 'private-refresh', user: { id: '1', email: 'user@example.com' } }))
    else if (req.url === '/auth/me' && req.method === 'GET') res.end(JSON.stringify({ user: { id: '1', email: 'user@example.com' } }))
    else if (req.url === '/auth/change-password' && JSON.parse(body).currentPassword === 'wrong') { res.statusCode = 400; res.end(JSON.stringify({ message: 'Current password is incorrect' })) }
    else if (req.url === '/auth/me' && req.method === 'PATCH') res.end(JSON.stringify({ user: { id: '1', email: 'user@example.com', name: JSON.parse(body).name } }))
    else res.end(JSON.stringify({ ok: true }))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  process.env.APP_ORIGIN = 'http://localhost:3100'
  process.env.AUTH_API_URL = `http://127.0.0.1:${server.address().port}`
  const security = load('lib/auth-security.ts')
  const authServer = load('lib/auth-server.ts', { 'server-only': {}, 'next/headers': {} })
  const route = load('app/api/auth/[action]/route.ts', { 'next/server': require('next/server'), '@/lib/auth-server': authServer, '@/lib/auth-security': security, '@/lib/rate-limit': rateLimit })
  const call = (method, action, { headers = {}, body } = {}) => route[method](new NextRequest(`http://localhost:3100/api/auth/${action}`, { method, headers, body }), { params: Promise.resolve({ action }) })
  return { calls, call, close: async () => { server.close(); await once(server, 'close') } }
}

const trusted = { origin: 'http://localhost:3100', 'x-requested-with': 'Shotclock', 'content-type': 'application/json' }

test('gateway enforces origin and keeps rotating credentials in HTTP-only cookies', async () => {
  const { calls, call, close } = await gateway()
  try {
    assert.equal((await call('POST', 'register', { headers: trusted, body: '{}' })).status, 404)
    const blocked = await call('POST', 'login', { headers: { ...trusted, origin: 'http://evil.example' }, body: '{}' })
    assert.equal(blocked.status, 403)
    const expired = await call('POST', 'refresh', { headers: trusted, body: '{"refreshToken":"ignored"}' })
    assert.equal(expired.status, 401)
    assert.equal(calls.length, 0)
    const response = await call('POST', 'login', { headers: trusted, body: JSON.stringify({ email: 'user@example.com', password: 'a long password' }) })
    assert.equal(response.status, 200)
    assert.doesNotMatch(await response.text(), /private-access|private-refresh/)
    const cookies = response.headers.getSetCookie()
    assert.equal(cookies.length, 2)
    assert.ok(cookies.every((cookie) => /HttpOnly/i.test(cookie) && /SameSite=lax/i.test(cookie)))
    const cookie = cookies.map((value) => value.split(';')[0]).join('; ')
    const me = await call('GET', 'me', { headers: { cookie } })
    assert.equal(me.status, 200)
    assert.equal(calls.at(-1).authorization, 'Bearer private-access')
    const refreshed = await call('POST', 'refresh', { headers: { ...trusted, cookie }, body: '{}' })
    assert.equal(refreshed.status, 200)
    assert.equal(calls.at(-1).body.refreshToken, 'private-refresh')
    const logout = await call('POST', 'logout', { headers: { ...trusted, cookie }, body: '{}' })
    assert.equal(logout.status, 200)
    assert.ok(logout.headers.getSetCookie().every((value) => /Max-Age=0/i.test(value)))
  } finally { await close() }
})

test('account actions forward the session, surface upstream messages and clear cookies after deletion', async () => {
  const { calls, call, close } = await gateway()
  try {
    const cookie = 'shotclock-access=private-access; shotclock-refresh=private-refresh'
    const anonymous = await call('POST', 'change-password', { headers: trusted, body: JSON.stringify({ currentPassword: 'a', newPassword: 'b' }) })
    assert.equal(anonymous.status, 401)
    const wrong = await call('POST', 'change-password', { headers: { ...trusted, cookie }, body: JSON.stringify({ currentPassword: 'wrong', newPassword: 'a long new password' }) })
    assert.equal(wrong.status, 400)
    assert.equal((await wrong.json()).error, 'Current password is incorrect')
    const renamed = await call('PATCH', 'me', { headers: { ...trusted, cookie }, body: JSON.stringify({ name: 'Coach' }) })
    assert.equal(renamed.status, 200)
    assert.equal((await renamed.json()).user.name, 'Coach')
    assert.deepEqual(calls.at(-1), { method: 'PATCH', path: '/auth/me', authorization: 'Bearer private-access', body: { name: 'Coach' } })
    const forged = await call('DELETE', 'me', { headers: { ...trusted, origin: 'http://evil.example', cookie }, body: JSON.stringify({ password: 'x' }) })
    assert.equal(forged.status, 403)
    const deleted = await call('DELETE', 'me', { headers: { ...trusted, cookie }, body: JSON.stringify({ password: 'a long password' }) })
    assert.equal(deleted.status, 200)
    assert.equal(calls.at(-1).method, 'DELETE')
    assert.ok(deleted.headers.getSetCookie().every((value) => /Max-Age=0/i.test(value)))
  } finally { await close() }
})

function accessGateway(reply) {
  const calls = []
  const mocks = {
    '@/lib/rate-limit': rateLimit,
    '@/lib/auth-security': load('lib/auth-security.ts'),
    '@/lib/official-roles': load('lib/official-roles.ts'),
    '@/lib/auth-server': {
      ACCESS_COOKIE: 'test-session', appOrigin: () => trusted.origin,
      apiFetch: async (path, options) => {
        calls.push({ path, authorization: options.headers.authorization, body: options.body && JSON.parse(options.body) })
        return reply()
      },
    },
  }
  const invitations = load('app/api/invitations/[action]/route.ts', mocks)
  const league = load('app/api/league/[...path]/route.ts', mocks)
  function call(method, path, body, headers = trusted) {
    const request = new NextRequest(trusted.origin + '/api/' + path, { method, headers, body: JSON.stringify(body) })
    const [group, ...parts] = path.split('/')
    const params = Promise.resolve({ action: parts[0], path: parts })
    return (group === 'league' ? league : invitations)[method](request, { params })
  }
  return { calls, call }
}

const signedIn = { ...trusted, cookie: 'test-session=example' }

test('league requests and refresh preserve the remaining wait without clearing the session', async () => {
  const { call, close } = await gateway()
  try {
    const limited = accessGateway(() => Response.json({ message: 'internal detail' }, { status: 429, headers: { 'Retry-After': '13' } }))
    for (const response of [
      await limited.call('POST', 'invitations/lookup', { token: 'invitation' }),
      await limited.call('POST', 'league/season-teams/11111111-1111-4111-8111-111111111111/roster', {}, signedIn),
      await call('POST', 'refresh', { headers: { ...trusted, cookie: 'shotclock-refresh=throttled' }, body: '{}' }),
    ]) {
      assert.equal(response.status, 429)
      assert.equal(response.headers.get('retry-after'), '13')
      assert.equal(response.headers.get('cache-control'), 'no-store')
      assert.equal(response.headers.get('set-cookie'), null)
      assert.deepEqual(await response.json(), { error: 'Too many requests. Please try again in 13 seconds.', retryAfterSeconds: 13 })
    }
  } finally { await close() }
})

test('a malformed retry delay is never echoed or replaced with a guessed wait', async () => {
  const { call } = accessGateway(() => new Response(null, { status: 429, headers: { 'Retry-After': 'unknown' } }))
  const response = await call('GET', 'league/organizations', undefined, signedIn)
  assert.equal(response.status, 429)
  assert.equal(response.headers.get('retry-after'), null)
  assert.deepEqual(await response.json(), { error: 'Too many requests. Please try again shortly.' })
})

test('invitation actions enforce origin, marker, session, JSON and bounded input', async () => {
  const { calls, call } = accessGateway(() => Response.json({}))
  for (const action of ['lookup', 'register', 'accept']) {
    const path = 'invitations/' + action
    assert.equal((await call('POST', path, {}, { ...signedIn, origin: 'https://elsewhere.test' })).status, 403)
    assert.equal((await call('POST', path, {}, { ...signedIn, 'x-requested-with': '' })).status, 403)
    assert.equal((await call('POST', path, {}, { ...signedIn, 'content-type': 'text/plain' })).status, 415)
    assert.equal((await call('POST', path, { token: 'x'.repeat(8192) }, signedIn)).status, 413)
    assert.equal((await call('POST', path, { token: null }, signedIn)).status, 400)
  }
  assert.equal((await call('POST', 'invitations/register', { token: 'sample' })).status, 400)
  assert.equal((await call('POST', 'invitations/accept', { token: 'sample' })).status, 401)
  assert.equal((await call('POST', 'invitations/other', {})).status, 404)
  assert.equal(calls.length, 0)
})

test('all invitation types use the invited address and only accept receives a session', async () => {
  for (const type of ['onboarding', 'transfer', 'scorekeeper']) {
    const invitation = { type, organizationName: 'Club', email: 'invited@example.org', status: 'pending', accountExists: false }
    const { calls, call } = accessGateway(() => Response.json({ ...invitation, organizationId: 'one', accessToken: 'must-be-filtered' }))
    const input = { token: 'sample', password: 'a test password', name: ' Coach ', email: 'other@example.org' }
    const lookup = await call('POST', 'invitations/lookup', input, signedIn)
    assert.equal(lookup.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await lookup.json(), invitation)
    for (const action of ['register', 'accept']) {
      const result = await call('POST', 'invitations/' + action, input, signedIn)
      assert.deepEqual(await result.json(), { type, organizationId: 'one' })
    }
    assert.deepEqual(calls, [
      { path: '/invitations/lookup', authorization: undefined, body: { token: 'sample' } },
      { path: '/invitations/register', authorization: undefined, body: { token: 'sample', name: 'Coach', password: input.password } },
      { path: '/invitations/accept', authorization: 'Bearer example', body: { token: 'sample' } },
    ])
  }
})

test('organization gateway permits only rename and preserves scoped child writes', async () => {
  const { call, calls } = accessGateway(() => Response.json({ ok: true }))
  const org = 'league/organizations/11111111-1111-4111-8111-111111111111'
  for (const [method, path] of [['POST', 'league/organizations'], ['POST', org + '/archive'], ['POST', org + '/restore'], ['DELETE', org], ['POST', 'league/invitations/accept']]) {
    assert.equal((await call(method, path, {}, signedIn)).status, 404)
  }
  assert.equal((await call('PATCH', org, { name: 'New', suspended_at: null }, signedIn)).status, 400)
  assert.equal(calls.length, 0)
  assert.equal((await call('PATCH', org, { name: 'New' }, signedIn)).status, 200)
  assert.equal((await call('POST', org + '/leagues', { name: 'League' }, signedIn)).status, 200)
})

test('suspension has a stable code through both gateways without upstream detail', async () => {
  const { call } = accessGateway(() => Response.json({ code: 'ORGANIZATION_SUSPENDED', message: 'internal detail' }, { status: 403 }))
  for (const response of [await call('GET', 'league/organizations', undefined, signedIn), await call('POST', 'invitations/accept', { token: 'sample' }, signedIn)]) {
    assert.equal(response.status, 403)
    assert.deepEqual(await response.json(), { code: 'ORGANIZATION_SUSPENDED', error: 'Organization access is suspended.' })
  }
})

test('official invitations pass through only valid league roles and owner edits require a session', async () => {
  for (const role of ['timekeeper', 'statistician', 'scorekeeper', 'owner']) {
    const { call } = accessGateway(() => Response.json({
      type: 'scorekeeper', role, leagueName: 'Spring', organizationName: 'Club',
      email: 'staff@example.test', status: 'pending', accountExists: true,
    }))
    for (const action of ['lookup', 'accept']) {
      const res = await call('POST', 'invitations/' + action, { token: 'sample' }, signedIn)
      assert.equal(res.status, role === 'owner' ? 503 : 200)
      if (res.ok) assert.equal((await res.json()).role, role)
    }
  }
  const { call, calls } = accessGateway(() => Response.json({ role: 'timekeeper' }))
  const path = 'league/league-members/11111111-1111-4111-8111-111111111111'
  assert.equal((await call('PATCH', path, { role: 'timekeeper' })).status, 401)
  assert.equal((await call('PATCH', path, { role: 'timekeeper' }, signedIn)).status, 200)
  assert.deepEqual(calls.map(item => item.body), [{ role: 'timekeeper' }])
})

test('staff invitations pass through only with an organization admin role', async () => {
  const invite = { type: 'staff', role: 'admin', email: 'staff@example.test', organizationName: 'Club', accountExists: false, status: 'pending' }
  const { call } = accessGateway(() => Response.json(invite))
  const found = await call('POST', 'invitations/lookup', { token: 'invite' })
  assert.equal(found.status, 200)
  assert.deepEqual(await found.json(), invite)
  for (const action of ['register', 'accept']) {
    const gateway = accessGateway(() => Response.json({ type: 'staff', role: 'admin', organizationId: 'club' }))
    const response = await gateway.call('POST', 'invitations/' + action, { token: 'invite', name: 'Sam', password: 'test-only' }, signedIn)
    assert.deepEqual(await response.json(), { type: 'staff', role: 'admin', organizationId: 'club' })
  }
  invite.role = 'owner'
  assert.equal((await call('POST', 'invitations/lookup', { token: 'invite' })).status, 503)
})
