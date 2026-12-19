import { test } from 'node:test'
import assert from 'node:assert/strict'
import { privacyGateway } from '../lib/privacy-gateway.ts'
import { validAcceptance } from '../lib/privacy.ts'

const origin = 'https://app.example.test'
const accepted = { userId: 'one', termsVersion: 'a', noticeVersion: 'b', acceptedAt: '2026-12-19T00:00:00Z' }
const headers = {
  origin,
  'x-requested-with': 'Shotclock',
  'x-shotclock-user': 'one',
  'content-type': 'application/json',
}
const write = (body: object, extra = {}) =>
  new Request(origin, { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(body) })
const noCall = async (): Promise<Response> => assert.fail('Unexpected upstream request')

test('a valid decision belongs to the current user and exact version pair', () => {
  assert.equal(validAcceptance(accepted, 'one'), true)
  assert.equal(validAcceptance({ ...accepted, acceptedAt: null }, 'one'), true)
  for (const invalid of [
    null,
    {},
    { ...accepted, userId: 'other' },
    { ...accepted, acceptedAt: 'invalid' },
    { ...accepted, noticeVersion: '' },
  ])
    assert.equal(validAcceptance(invalid, 'one'), false)
})

test('only private, same-origin requests reach the configured privacy routes', async () => {
  const form = { kind: 'access', details: 'My account' }
  for (const [request, path, status] of [
    [write(form, { origin: 'https://other.example.test' }), 'requests', 403],
    [write(form, { 'x-requested-with': '' }), 'requests', 403],
    [write({ ...form, requesterId: 'two' }), 'requests', 400],
    [write({ ...form, details: 'a'.repeat(17000) }), 'requests', 400],
    [write({ acknowledgeNotice: 'true' }), 'acceptance', 400],
    [new Request(origin + '?page=1&page=2'), 'requests', 400],
    [new Request(origin + '?userId=other'), 'requests', 400],
    [new Request(origin), '../admin/privacy-requests', 404],
  ] as const) {
    const response = await privacyGateway(request, path, 'test', origin, noCall)
    assert.equal(response.status, status)
    assert.match(response.headers.get('cache-control')!, /no-store/)
  }
  assert.equal((await privacyGateway(write(form), 'requests', undefined, origin, noCall)).status, 401)
})

test('a changed session cannot acknowledge documents on behalf of another account', async () => {
  const result = await privacyGateway(
    write({ acceptTerms: true, acknowledgeNotice: true }),
    'acceptance',
    'test',
    origin,
    async (path) => {
      assert.equal(path, '/auth/me')
      return Response.json({ user: { id: 'two' } })
    },
  )
  assert.equal(result.status, 409)
})

test('uses one credential server-side and strips response credentials and upstream headers', async () => {
  const paths: string[] = []
  const body = { kind: 'deletion', details: 'Remove my record' }
  const response = await privacyGateway(write(body), 'requests', 'test', origin, async (path, init) => {
    paths.push(path)
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer test')
    if (path === '/auth/me') return Response.json({ user: { id: 'one' } })
    assert.deepEqual(JSON.parse(String(init.body)), body)
    return Response.json({ id: 'created', accessToken: 'synthetic' }, { headers: { 'set-cookie': 'test' } })
  })
  assert.deepEqual(paths, ['/auth/me', '/privacy/requests'])
  assert.equal(response.headers.has('set-cookie'), false)
  assert.deepEqual(await response.json(), { id: 'created' })
})
