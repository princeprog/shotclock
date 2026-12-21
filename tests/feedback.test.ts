import { test } from 'node:test'
import assert from 'node:assert/strict'
import { feedbackContext, safePath, safeReference, validComment, validFeedback } from '../lib/feedback.ts'

test('context keeps only the path and plain device details', () => {
  const context = feedbackContext({
    pathname: '/manage/teams',
    userAgent: 'x'.repeat(400),
    width: 390.4,
    height: 844,
    online: false,
    errorReference: 'ERR-0A1B2C3D',
    release: '2026.12.20+abc123',
  })
  assert.deepEqual(context, { online: false, page: '/manage/teams', browser: 'x'.repeat(300), viewport: '390x844', errorReference: 'ERR-0A1B2C3D', release: '2026.12.20+abc123' })
  assert.ok(validFeedback({ kind: 'question', summary: 'How?', details: 'Details', context }))
  assert.deepEqual(feedbackContext({ pathname: 'javascript:alert(1)', userAgent: '', width: 0, height: 0, online: true, errorReference: '<x>', release: 'bad release' }), { online: true })
})

test('paths and references from links are restricted to safe values', () => {
  assert.equal(safePath('/help/faq?q=Jane#access'), '/help/faq')
  assert.equal(safePath('//evil.example.test/x'), undefined)
  assert.equal(safePath('https://evil.example.test'), undefined)
  assert.equal(safePath('/a b'), undefined)
  assert.equal(safePath(['/help']), undefined)
  assert.equal(safeReference('ERR-0A1B2C3D'), 'ERR-0A1B2C3D')
  assert.equal(safeReference('2371553279'), '2371553279')
  assert.equal(safeReference('ERR 1'), undefined)
})

test('feedback and comments follow the API limits', () => {
  const valid = { kind: 'problem', impact: 'minor', summary: '  Typo  ', details: 'On the standings page' }
  assert.ok(validFeedback(valid))
  assert.ok(!validFeedback({ ...valid, summary: '  a  ' }))
  assert.ok(!validFeedback({ ...valid, kind: 'question' }))
  assert.ok(validFeedback({ kind: 'question', summary: 'Pairing', details: 'How?', organizationId: '3f0e8d1a-2b4c-4d6e-8f10-123456789abc' }))
  assert.ok(validComment({ body: 'More details' }))
  assert.ok(!validComment({ body: ' ' }))
  assert.ok(!validComment({ body: 'x'.repeat(2001) }))
})
