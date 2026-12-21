import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pageErrorBody, reportPageError, validPageError } from '../lib/page-error.ts'
import { supportGateway } from '../lib/support-gateway.ts'

const origin = 'https://app.example.test'

test('page error reports carry a bounded name, message, path and stack only', () => {
  const error = new TypeError('Cannot read properties of undefined (reading "name")')
  const body = pageErrorBody(error, '/manage/teams?search=Jane#row')
  assert.equal(body.name, 'TypeError')
  assert.equal(body.page, '/manage/teams')
  assert.ok(body.stack && body.stack.length <= 4000)
  assert.ok(validPageError(body))
  assert.deepEqual(pageErrorBody({ name: '<b>', message: '  ' }, 'javascript:x'), { name: 'Error', message: 'Unknown error', page: '/' })
  assert.equal(pageErrorBody({ message: 'x'.repeat(2000) }, '/').message.length, 1000)
  assert.ok(!validPageError({ ...body, user: 'one' }))
  assert.ok(!validPageError({ ...body, page: '/manage/teams?search=Jane' }))
  assert.ok(!validPageError({ ...body, stack: '' }))
})

test('each error is reported once and only a well-formed reference is shown', async () => {
  const calls: RequestInit[] = []
  const send = (async (_url: string, init: RequestInit) => {
    calls.push(init)
    return Response.json({ reference: 'ERR-0A1B2C3D' })
  }) as typeof fetch
  const error = new Error('Broken')
  assert.equal(await reportPageError(error, '/', send), 'ERR-0A1B2C3D')
  assert.equal(await reportPageError(error, '/', send), 'ERR-0A1B2C3D')
  assert.equal(calls.length, 1)
  assert.equal(new Headers(calls[0].headers).get('x-requested-with'), 'Shotclock')
  assert.equal(await reportPageError(new Error('Other'), '/', (async () => Response.json({ reference: '<script>' })) as typeof fetch), null)
  assert.equal(await reportPageError(new Error('Signed out'), '/', (async () => new Response(null, { status: 401 })) as typeof fetch), null)
  assert.equal(await reportPageError(new Error('Offline'), '/', (async () => { throw new TypeError('fetch failed') }) as typeof fetch), null)
})

test('the gateway forwards same-origin error reports without an account check', async () => {
  const body = pageErrorBody(new Error('Broken'), '/manage/games')
  const request = (extra = {}, payload: unknown = body) => new Request(origin, {
    method: 'POST',
    headers: { origin, 'x-requested-with': 'Shotclock', 'content-type': 'application/json', ...extra },
    body: JSON.stringify(payload),
  })
  const noCall = async (): Promise<Response> => assert.fail('Unexpected upstream request')
  assert.equal((await supportGateway(request({ 'x-requested-with': '' }), ['errors'], 'token', origin, noCall)).status, 403)
  assert.equal((await supportGateway(request({}, { ...body, extra: 1 }), ['errors'], 'token', origin, noCall)).status, 400)
  assert.equal((await supportGateway(request(), ['errors'], undefined, origin, noCall)).status, 401)
  assert.equal((await supportGateway(new Request(origin), ['errors'], 'token', origin, noCall)).status, 404)
  const paths: string[] = []
  const response = await supportGateway(request(), ['errors'], 'token', origin, async (path, init) => {
    paths.push(path)
    assert.deepEqual(JSON.parse(String(init.body)), body)
    return Response.json({ reference: 'ERR-0A1B2C3D' }, { status: 201 })
  })
  assert.deepEqual(paths, ['/support/errors'])
  assert.deepEqual([response.status, await response.json()], [201, { reference: 'ERR-0A1B2C3D' }])
})
