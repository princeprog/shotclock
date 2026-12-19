// Run with node --test tests/linked-timeouts.browser.mjs, with Playwright and
// esbuild on NODE_PATH. Render just the two consoles in isolated browser contexts.
// All traffic is fulfilled in memory. No application server or account is needed.
import assert from 'node:assert/strict'
import { test, before, after } from 'node:test'
import { createRequire } from 'node:module'
import { readFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { withPending } from '../lib/live-scoring.ts'
import { advance, initialTimers } from '../lib/timers.ts'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const origin = 'http://localhost:48091'
const shots = process.env.SHOTCLOCK_SCREENSHOTS
let browser, js, css

before(async () => {
  const entry = `
    import { createRoot } from 'react-dom/client'
    import { QueryClientProvider, QueryClient } from '@tanstack/react-query'
    import { ScorekeeperConsole } from './components/scorekeeper-console'
    import { ClockConsole } from './components/clock-console'
    const clock = location.pathname === '/operator'
    localStorage.setItem('shotclock:device-id', clock ? '22222222-2222-4222-8222-222222222222' : '11111111-1111-4111-8111-111111111111')
    const Console = clock ? ClockConsole : ScorekeeperConsole
    createRoot(document.getElementById('root')).render(
      <QueryClientProvider client={new QueryClient()}>
        <Console gameId="fixture" userId={clock ? 'operator' : 'scorer'} />
      </QueryClientProvider>
    )
  `
  const { outputFiles } = await require('esbuild').build({
    stdin: { contents: entry, resolveDir: process.cwd(), loader: 'tsx' },
    write: false, outdir: 'fixture', bundle: true, jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{
      name: 'fixture-navigation',
      setup(bundle) {
        bundle.onResolve({ filter: /^next\/(link|navigation|image)$/ }, ({ path }) => ({ path, namespace: 'fixture' }))
        bundle.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({
          contents: path === 'next/navigation' ? 'export function redirect() { throw Error("Unexpected redirect") }'
            : path === 'next/link' ? 'export default "a"' : 'export default "img"',
        }))
      },
    }],
  })
  js = outputFiles.find((file) => file.path.endsWith('.js')).text
  const from = resolve('app/globals.css')
  const styles = readFileSync(from, 'utf8').replace('@import "tailwindcss";', '@import "tailwindcss" source(none); @source "../components";')
  const global = await require('postcss')([require('@tailwindcss/postcss')()]).process(styles, { from })
  css = global.css + outputFiles.find((file) => file.path.endsWith('.css')).text
  browser = await chromium.launch({ headless: true })
})
after(async () => { await browser?.close() })

const scorerDevice = '11111111-1111-4111-8111-111111111111'
const operatorDevice = '22222222-2222-4222-8222-222222222222'
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' })
const team = (name) => ({
  name, seasonTeamId: name, score: 0, teamFouls: 0, timeouts: 0, inBonus: false,
  players: ['Alex Cruz', 'Ben Lim', 'Chris Tan'].map((player, i) => ({
    rosterId: name + i, name: player, jersey: i + 5, participation: i === 2 ? 'dnp' : 'unmarked',
    points: 0, assists: 0, rebounds: 0, steals: 0, blocks: 0, fouls: 0, turnovers: 0,
  })),
})

async function checkLayout(page, name) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  if (shots) {
    mkdirSync(shots, { recursive: true })
    await page.screenshot({ path: join(shots, name + '.png'), fullPage: true })
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), name)
}

async function fixture(t, mode, operator = false) {
  const split = mode === 'split'
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
  page.setDefaultTimeout(6500)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  t.after(async () => { await page.close(); assert.deepEqual(errors, []) })
  const game = {
    gameId: 'fixture', version: 1, status: 'live', live: true, period: 4,
    leagueName: 'Test league', divisionName: 'Open', seasonStatus: 'active', recordedPlays: 0,
    role: operator ? 'timekeeper' : split ? 'statistician' : 'owner',
    permissions: { score: !operator, clock: operator || !split, displays: false, reopen: false },
    format: { periodCount: 4, periodMinutes: 10, overtimeMinutes: 5, bonusFouls: 5 },
    periodScores: [{ period: 4, home: 0, away: 0 }], home: team('Home'), away: team('Away'),
    plays: [], scorer: { userId: 'scorer', deviceId: scorerDevice, claimId: 'claim', name: 'Scorer' },
    timing: mode === 'stats' ? null : {
      ...initialTimers(600000, 60, 24, 14), revision: 0, epoch: 1,
      operator: { userId: split ? 'operator' : 'scorer', deviceId: split ? operatorDevice : scorerDevice, name: 'Operator' },
    },
  }
  const api = { page, game, calls: [], loseReply: false, disconnected: false }
  const applied = new Set()
  await page.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== origin) return route.abort()
    if (request.isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body:
      '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/style.css"><div id="root"></div><script src="/console.js"></script></html>' })
    if (url.pathname === '/console.js') return route.fulfill({ contentType: 'text/javascript', body: js })
    if (url.pathname === '/style.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (url.pathname === '/shotclock-mark.svg') return route.fulfill({ path: resolve('public/shotclock-mark.svg') })
    const path = url.pathname.split('/live')[1]
    if (path === undefined || path === '/stream') return route.fulfill({ status: 204 })
    if (request.method() === 'POST' && path !== '/clock/heartbeat') {
      const body = request.postDataJSON()
      api.calls.push({ path, body })
      if (api.disconnected) return route.abort('internetdisconnected')
      if (path === '/clock/commands' && !applied.has(body.commandId)) {
        applied.add(body.commandId)
        const { action, commandId, seasonTeamId, at } = body
        const side = seasonTeamId === 'Home' ? 'home' : 'away'
        if (action === 'requestTimeout') game.linkedTimeout = { status: 'pending', side, id: commandId, period: 4 }
        else if (action === 'withdrawTimeout') game.linkedTimeout.status = 'cancelled'
        else {
          game.timing = { ...advance(game.timing, action, at), revision: game.timing.revision + 1 }
          if (action === 'chargeTimeout') game.linkedTimeout = { id: commandId, side, period: 4 }
          if (action === 'chargeTimeout' || action === 'confirmTimeout') {
            game.linkedTimeout.status = 'active'
            game[game.linkedTimeout.side].timeouts++
          }
          if (action === 'cancelTimeout') game.linkedTimeout.status = 'completed'
          if (action === 'declineTimeout') game.linkedTimeout.status = 'cancelled'
        }
      }
      if (path === '/events' || path === '/participation') {
        const queue = path === '/events' ? body.events.map((play) => ({ type: 'play', play })) : [{ type: 'participation', ...body }]
        Object.assign(game, withPending(game, queue))
      }
      game.version++
      if (api.loseReply) {
        api.loseReply = false
        return route.abort('connectionreset')
      }
    }
    if (game.timing) game.timing.serverNow = Date.now()
    const snapshot = structuredClone(game)
    if (operator) {
      delete snapshot.scorer
      delete snapshot.plays
      delete snapshot.home.players
      delete snapshot.away.players
    }
    return route.fulfill({ json: snapshot })
  })
  return api
}

test('statistics, fast taps, offline appearance and final review on a phone', async (t) => {
  const { page, game, calls } = await fixture(t, 'stats')
  await page.goto(origin)
  await button(page, 'Select Alex Cruz, number 5, Home').click()
  await page.context().setOffline(true)
  await page.getByText(/Offline · sync before/).waitFor()
  await button(page, /^\+2/).dblclick()
  await button(page, 'Undo').click()
  await page.context().setOffline(false)
  await page.getByText('Server confirmed').first().waitFor()
  assert.equal(game.home.players[0].participation, 'played')
  assert.equal(game.home.score, 0)
  await button(page, /^\+2/).dblclick()
  await button(page, 'Finish game').first().waitFor()
  await button(page, 'Timeout for Away').click()
  await page.getByText('Away timeout', { exact: false }).first().waitFor()
  await button(page, 'Finish game').first().click()
  assert.equal(game.home.score, 2)
  assert.equal(game.away.timeouts, 1)
  assert.equal(calls.some(({ path }) => path === '/clock/commands'), false)
  await page.setViewportSize({ width: 390, height: 844 })
  const dialog = page.getByRole('dialog')
  await dialog.getByText('Check unmarked players').waitFor()
  assert.match(await dialog.innerText(), /Home \(1\).*#6/)
  assert.doesNotMatch(await dialog.innerText(), /#7/)
  assert.equal(await button(page, 'Confirm final score').isEnabled(), true)
  assert.equal(await button(page, 'Back to scoring').evaluate((button) => button === document.activeElement), true)
  await checkLayout(page, 'finish')
  await button(page, 'Back to scoring').click()
  await checkLayout(page, 'roster')
})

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
  const operator = await fixture(t, 'split', true)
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
  const { page, game, calls } = await fixture(t, 'split', true)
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
