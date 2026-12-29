// Run with node --test tests/linked-timeouts.browser.mjs. See tests/fixtures/live-consoles.mjs for the setup.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { button, checkLayout, fixture, origin } from './fixtures/live-consoles.mjs'

test('a solo timeout uses one durable command after a lost response', async (t) => {
  const api = await fixture(t, 'solo')
  const { page, game, calls } = api
  await page.goto(origin)
  await page.getByText('You control the clocks').waitFor()
  api.loseReply = true
  await button(page, 'Start timeout for Home').dblclick()
  await button(page, 'End timeout').waitFor()
  await page.getByText('Offline · local timing').waitFor()
  await page.getByText(/1 timeout used/).first().waitFor()
  await checkLayout(page, 'solo')
  await page.getByText('You control the clocks').waitFor()
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[0], calls[1])
  assert.equal(calls[0].body.action, 'chargeTimeout')
  assert.equal(calls[0].body.scorerClaimId, 'claim')
  assert.equal(game.home.timeouts, 1)
  await button(page, 'Pause timeout').click()
  await button(page, 'Resume timeout').click()
  await button(page, 'End timeout').click()
  await button(page, 'Start timeout for Away').waitFor()
  await page.getByText('Server confirmed').first().waitFor()
  assert.equal(calls.some(({ path }) => path === '/events'), false)
})

test('a scorer requests, withdraws and requests again, the timekeeper links without a restart', async (t) => {
  const scorer = await fixture(t, 'split')
  const operator = await fixture(t, 'split', { operator: true })
  await scorer.page.setViewportSize({ width: 390, height: 844 })
  await scorer.page.goto(origin)
  await button(scorer.page, 'Request timeout for Home').click()
  await button(scorer.page, 'Withdraw request').click()
  await scorer.page.getByText('Server confirmed').first().waitFor()
  assert.equal(scorer.game.linkedTimeout.status, 'cancelled')
  await button(scorer.page, 'Request timeout for Home').click()
  await button(scorer.page, 'Withdraw request').waitFor()
  await scorer.page.getByText('Server confirmed').first().waitFor()
  assert.equal(scorer.game.linkedTimeout.status, 'pending')
  assert.equal(scorer.game.home.timeouts, 0)
  await checkLayout(scorer.page, 'pending')
  await scorer.page.setViewportSize({ width: 320, height: 640 })
  await checkLayout(scorer.page, 'pending-narrow')
  const requested = scorer.game.linkedTimeout
  const started = Date.now() - 12000
  operator.game.linkedTimeout = { ...requested }
  operator.game.timing.timeout = { ms: 60000, since: started }
  await operator.page.goto(origin + '/operator')
  await button(operator.page, 'Confirm & link').waitFor()
  await checkLayout(operator.page, 'operator')
  await operator.page.setViewportSize({ width: 390, height: 844 })
  await checkLayout(operator.page, 'operator-phone')
  await operator.page.setViewportSize({ width: 320, height: 640 })
  await checkLayout(operator.page, 'operator-narrow')
  await button(operator.page, 'Confirm & link').click()
  await button(operator.page, 'End timeout').waitFor()
  assert.equal(operator.calls[0].body.timeoutId, requested.id)
  assert.equal(operator.calls[0].body.seasonTeamId, undefined)
  assert.equal(operator.game.timing.timeout.since, started)
  assert.equal(operator.game.home.timeouts, 1)
})

test('reloading an unsent charge after a scorer takeover requires clock review', async (t) => {
  const api = await fixture(t, 'solo')
  const { page, game, calls } = api
  await page.goto(origin)
  await page.getByText('You control the clocks').waitFor()
  api.disconnected = true
  await button(page, 'Start timeout for Home').click()
  await page.getByText('Offline · local timing').waitFor()
  game.scorer.claimId = 'replacement'
  game.version++
  api.disconnected = false
  await page.reload()
  await page.getByText(/Scoring control changed/).waitFor()
  page.once('dialog', (dialog) => dialog.accept())
  await button(page, 'Review and use server time').click()
  await page.getByText('You control the clocks').waitFor()
  assert.equal(calls.length, 1)
  assert.equal(game.home.timeouts, 0)
  assert.equal(game.timing.timeout, null)
})

test('a timekeeper can decline without starting a clock or confirm a fresh countdown', async (t) => {
  const { page, game, calls } = await fixture(t, 'split', { operator: true })
  game.linkedTimeout = { id: 'first', side: 'away', period: 4, status: 'pending' }
  await page.goto(origin + '/operator')
  await button(page, 'Decline').click()
  await button(page, 'Start timeout').waitFor()
  assert.equal(game.away.timeouts, 0)
  assert.equal(game.timing.timeout, null)
  game.linkedTimeout = { ...game.linkedTimeout, id: 'second', status: 'pending' }
  game.version++
  await page.reload()
  await button(page, 'Confirm & start').click()
  await button(page, 'End timeout').waitFor()
  assert.deepEqual(calls.map(({ body }) => body.timeoutId), ['first', 'second'])
  assert.equal(game.away.timeouts, 1)
  assert.equal(game.timing.timeout.ms, 60000)
})
