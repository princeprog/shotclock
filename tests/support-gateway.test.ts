import { test } from 'node:test'
import assert from 'node:assert/strict'
import { supportGateway } from '../lib/support-gateway.ts'

const origin = 'https://app.example.test'
const id = '3f0e8d1a-2b4c-4d6e-8f10-123456789abc'
const headers = { origin, 'x-requested-with': 'Shotclock', 'x-shotclock-user': 'one', 'content-type': 'application/json' }
const write = (body: unknown, extra = {}) =>
  new Request(origin, { method: 'POST', headers: { ...headers, ...extra }, body: typeof body === 'string' ? body : JSON.stringify(body) })
const noCall = async (): Promise<Response> => assert.fail('Unexpected upstream request')
const feedback = {
  kind: 'problem',
  impact: 'blocking',
  summary: 'Clock froze',
  details: 'The clock stopped in Q2.',
  context: { page: '/scorekeeping/games/' + id, browser: 'Synthetic', viewport: '1280x800', online: true, errorReference: 'ERR-0A1B2C3D' },
}

test('only same-origin, signed-in requests for known support routes are forwarded', async () => {
  for (const [request, path, status] of [
    [write(feedback, { origin: 'https://other.example.test' }), ['feedback'], 403],
    [write(feedback, { 'x-requested-with': '' }), ['feedback'], 403],
    [new Request(origin, { method: 'DELETE', headers }), ['feedback'], 404],
    [new Request(origin), ['feedback', id], 404],
    [new Request(origin), ['..', 'admin', 'feedback'], 404],
    [write({ body: 'More' }), ['feedback', 'not-a-uuid', 'comments'], 404],
    [new Request(origin + '?page=1&page=2'), ['feedback'], 400],
    [new Request(origin + '?page=0'), ['feedback'], 400],
    [new Request(origin + '?userId=two'), ['feedback'], 400],
  ] as const) {
    const response = await supportGateway(request, [...path], 'token', origin, noCall)
    assert.equal(response.status, status, `${request.method} ${path.join('/')}`)
    assert.match(response.headers.get('cache-control')!, /no-store/)
  }
  assert.equal((await supportGateway(write(feedback), ['feedback'], undefined, origin, noCall)).status, 401)
})

test('feedback bodies must match the API contract before credentials are attached', async () => {
  for (const body of [
    { ...feedback, submitterId: 'two' },
    { ...feedback, kind: 'praise' },
    { ...feedback, kind: 'suggestion' },
    { ...feedback, impact: 'severe' },
    { ...feedback, summary: 'Hi' },
    { ...feedback, details: 'x'.repeat(4001) },
    { ...feedback, organizationId: 'office' },
    { ...feedback, context: { ...feedback.context, page: '/manage/teams?search=Jane' } },
    { ...feedback, context: { ...feedback.context, cookie: 'value' } },
    { ...feedback, context: { ...feedback.context, online: 'yes' } },
    [feedback],
    'not json',
  ]) {
    assert.equal((await supportGateway(write(body), ['feedback'], 'token', origin, noCall)).status, 400, JSON.stringify(body).slice(0, 80))
  }
  assert.equal((await supportGateway(write({ body: '' }), ['feedback', id, 'comments'], 'token', origin, noCall)).status, 400)
  assert.equal((await supportGateway(write({ body: 'More', extra: 1 }), ['feedback', id, 'comments'], 'token', origin, noCall)).status, 400)
  assert.equal((await supportGateway(write({ ...feedback, details: 'x'.repeat(30000) }), ['feedback'], 'token', origin, noCall)).status, 400)
})

test('a changed account cannot send feedback under another identity', async () => {
  const response = await supportGateway(write(feedback), ['feedback'], 'token', origin, async (path) => {
    assert.equal(path, '/auth/me')
    return Response.json({ user: { id: 'two' } })
  })
  assert.equal(response.status, 409)
})

test('forwards with one server-side credential and strips credentials from responses', async () => {
  const calls: string[] = []
  const response = await supportGateway(write(feedback), ['feedback'], 'token', origin, async (path, init) => {
    calls.push(path)
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer token')
    if (path === '/auth/me') return Response.json({ user: { id: 'one' } })
    assert.deepEqual(JSON.parse(String(init.body)), feedback)
    return Response.json({ id, reference: 'FB-3F0E8D1A', status: 'new', accessToken: 'synthetic' }, { status: 201, headers: { 'set-cookie': 'x' } })
  })
  assert.deepEqual(calls, ['/auth/me', '/support/feedback'])
  assert.equal(response.status, 201)
  assert.equal(response.headers.has('set-cookie'), false)
  assert.deepEqual(await response.json(), { id, reference: 'FB-3F0E8D1A', status: 'new' })

  const listed = await supportGateway(new Request(origin + '?page=2'), ['feedback'], 'token', origin, async (path, init) => {
    assert.equal(path, '/support/feedback?page=2')
    assert.equal(init.method, 'GET')
    return Response.json({ items: [], hasMore: false })
  })
  assert.equal(listed.status, 200)
})

test('upstream failures become plain messages and keep a valid retry time', async () => {
  const fail = (status: number, extra: HeadersInit = {}) => async (path: string) =>
    path === '/auth/me' ? Response.json({ user: { id: 'one' } }) : Response.json({ message: 'internal detail' }, { status, headers: extra })
  const closed = await supportGateway(write({ body: 'More' }), ['feedback', id, 'comments'], 'token', origin, fail(409))
  assert.deepEqual([closed.status, (await closed.json()).error], [409, 'This feedback is closed. Send new feedback instead.'])
  const limited = await supportGateway(write(feedback), ['feedback'], 'token', origin, fail(429, { 'retry-after': '120' }))
  assert.deepEqual([limited.status, limited.headers.get('retry-after')], [429, '120'])
  const broken = await supportGateway(write(feedback), ['feedback'], 'token', origin, fail(500))
  assert.equal(broken.status, 503)
  assert.doesNotMatch(await broken.text(), /internal detail/)
  const offline = await supportGateway(new Request(origin), ['feedback'], 'token', origin, async () => { throw new TypeError('fetch failed') })
  assert.equal(offline.status, 503)
})
