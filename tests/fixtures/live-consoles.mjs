// Browser harness for the live consoles. Needs Playwright and esbuild on NODE_PATH.
// Renders just the two consoles in isolated browser contexts. All traffic is
// fulfilled in memory. No application server or account is needed.
import assert from 'node:assert/strict'
import { before, after } from 'node:test'
import { createRequire } from 'node:module'
import { readFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { hasPlays, withPending } from '../../lib/live-scoring.ts'
import { advance, initialTimers } from '../../lib/timers.ts'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
export const origin = 'http://localhost:48091'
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
          contents: path === 'next/navigation' ? 'export function redirect() { throw Error("Unexpected redirect") }; export const usePathname = () => "/games/fixture/live"'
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
export const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' })
const names = ['Alex Cruz', 'Ben Lim', 'Chris Tan', 'Christopher Montenegro-Villanueva', 'Dan Uy', 'Eli Go', 'Francis Dela Cruz', 'Gio Sy', 'Hans Ong', 'Ivan Yu', 'JP Ramos', 'Kobe Flores', 'Leo Dy', 'Miguel Santos', 'Nico Reyes', 'Oscar Chua', 'Paolo Garcia', 'Quin Ang']
const team = (name, size) => ({
  name, seasonTeamId: name, score: 0, teamFouls: 0, timeouts: 0, inBonus: false,
  players: names.slice(0, size).map((player, i) => ({
    rosterId: name + i, name: player, jersey: i + 5, participation: 'unmarked',
    points: 0, assists: 0, rebounds: 0, steals: 0, blocks: 0, fouls: 0, turnovers: 0,
  })),
})

export async function checkLayout(page, name, fullPage = true) {
  await page.evaluate(async () => {
    await document.fonts.ready
    // Let opening panels and toasts settle. Spinners never do.
    await Promise.allSettled(document.getAnimations().filter((animation) => animation.effect.getComputedTiming().endTime !== Infinity).map((animation) => animation.finished))
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  if (shots) {
    mkdirSync(shots, { recursive: true })
    await page.screenshot({ path: join(shots, name + '.png'), fullPage })
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), name)
}

export async function fixture(t, mode, { operator = false, players = 3, dark = false, starters = 5, ...changes } = {}) {
  const split = mode === 'split'
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, colorScheme: dark ? 'dark' : 'light' })
  page.setDefaultTimeout(6500)
  // Start with the first five of each team on the court, unless a test picks them itself.
  await page.addInitScript(([key, lineup]) => { if (localStorage.getItem(key) === null) localStorage.setItem(key, lineup) }, ['shotclock:on-court:scorer:fixture',
    JSON.stringify(Object.fromEntries(['Home', 'Away'].flatMap((side) => Array.from({ length: Math.min(starters, players) }, (_, i) => [side + i, true]))))])
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  t.after(async () => { await page.close(); assert.deepEqual(errors, []) })
  const game = {
    gameId: 'fixture', version: 1, status: 'live', live: true, period: 4,
    leagueName: 'Test league', divisionName: 'Open', seasonStatus: 'active', recordedPlays: 0,
    role: operator ? 'timekeeper' : split ? 'statistician' : 'owner',
    permissions: { score: !operator, clock: operator || !split, displays: false, reopen: false },
    format: { periodCount: 4, periodMinutes: 10, overtimeMinutes: 5, bonusFouls: 5 },
    periodScores: [{ period: 4, home: 0, away: 0 }], home: team('Home', players), away: team('Away', players),
    plays: [], scorer: { userId: 'scorer', deviceId: scorerDevice, claimId: 'claim', name: 'Scorer' },
    timing: mode === 'stats' ? null : {
      ...initialTimers(600000, 60, 24, 14), revision: 0, epoch: 1,
      operator: { userId: split ? 'operator' : 'scorer', deviceId: split ? operatorDevice : scorerDevice, name: 'Operator' },
    },
    ...changes,
  }
  const api = { page, game, calls: [], loseReply: false, disconnected: false }
  const applied = new Set()
  await page.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== origin) return route.abort()
    if (request.isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body:
      '<!doctype html><html lang="en"' + (dark ? ' class="dark"' : '') + '><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/style.css"><div id="root"></div><script src="/console.js"></script></html>' })
    if (url.pathname === '/console.js') return route.fulfill({ contentType: 'text/javascript', body: js })
    if (url.pathname === '/style.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (url.pathname === '/shotclock-mark.svg') return route.fulfill({ path: resolve('public/shotclock-mark.svg') })
    const path = url.pathname.split('/live')[1]
    if (path === undefined || path === '/stream') return route.fulfill({ status: 204 })
    if (request.method() === 'GET' && path === '/events') return route.fulfill({ json: game.plays })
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
      const [, eventId, change] = path.match(/^\/events\/(.+)\/(void|correct)$/) ?? []
      if (path === '/events' || eventId) {
        const queue = !eventId ? body.events.map((play) => ({ type: 'play', play })) : change === 'void' ? [{ type: 'void', eventId }]
          : [{ type: 'correct', eventId, commandId: body.commandId, expectedRevision: body.expectedRevision, event: body.event }]
        Object.assign(game, withPending(game, queue))
        game.plays = game.plays.map((play, i) => ({ ...play, pending: false, sequence: play.sequence || game.plays.length - i }))
        game.recordedPlays = game.plays.filter((play) => !play.voided).length
        for (const player of [...game.home.players, ...game.away.players]) player.participation = hasPlays(player) ? 'played' : 'unmarked'
      }
      if (path === '/start') Object.assign(game, { status: 'live', live: true, scorer: { userId: 'scorer', deviceId: scorerDevice, claimId: 'claim', name: 'Scorer' } })
      if (path === '/finish') {
        for (const player of [...game.home.players, ...game.away.players]) player.participation = hasPlays(player) || body.played.includes(player.rosterId) ? 'played' : 'dnp'
        Object.assign(game, { status: 'completed', finalScore: { home: game.home.score, away: game.away.score } })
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
