// Run with Playwright and esbuild on NODE_PATH. No network or database access.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
let browser, js, css

before(async () => {
  const entry = `
    import { createRoot } from 'react-dom/client'
    import { QueryClientProvider, QueryClient } from '@tanstack/react-query'
    import { GameScoresheetDialog } from './components/game-scoresheet'
    import { ScoresheetPages } from './components/game-scoresheet-pages'
    const root = createRoot(document.getElementById('root'))
    window.show = game => root.render(game ? <ScoresheetPages game={game} continuation /> :
      <QueryClientProvider client={new QueryClient()}>
        <GameScoresheetDialog gameId="fixture" open onClose={() => root.unmount()} />
      </QueryClientProvider>)
  `
  const { outputFiles } = await require('esbuild').build({
    stdin: { contents: entry, resolveDir: process.cwd(), loader: 'tsx' },
    write: false, outdir: 'fixture', bundle: true, jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  js = outputFiles.find(file => file.path.endsWith('.js')).text
  const from = resolve('app/globals.css')
  const styles = readFileSync(from, 'utf8').replace('@import "tailwindcss";', '@import "tailwindcss" source(none); @source "../components";')
  const global = await require('postcss')([require('@tailwindcss/postcss')()]).process(styles, { from })
  css = global.css + outputFiles.find(file => file.path.endsWith('.css')).text
  browser = await chromium.launch()
})
after(async () => { await browser?.close() })

const team = name => ({
  name, score: null, players: Array.from({ length: 14 }, (_, jersey) => ({
    jersey, name: name + ' player ' + jersey, participation: 'played',
    stats: { points: 0, rebounds: 0, assists: 0, steals: 0, blocks: 0, turnovers: 0, fouls: 0 },
  })),
})
const base = {
  league: 'City Basketball League', division: 'Open', stage: 'Championship', season: 'Winter 2026',
  timeZone: 'Asia/Manila', scheduledAt: '2026-12-19T16:00:00Z', generatedAt: '2026-12-19T15:30:00Z',
  venue: 'Community Gym', type: 'pregame', audience: 'internal', liveScored: false, forfeit: null,
  home: team('Riverside'), away: team('Valley'), periodCount: 4, periodMinutes: 10, overtimeMinutes: 5,
  bonusFouls: 5, periodScores: [], bestPlayer: null,
}
const final = {
  ...base, type: 'final', liveScored: true,
  home: { ...base.home, score: 25, players: base.home.players.slice(0, 12) },
  away: { ...base.away, score: 20, players: base.away.players.slice(0, 12) },
  periodScores: Array.from({ length: 5 }, (_, i) => ({ period: i + 1, home: 5, away: 4 })),
  bestPlayer: 'Riverside player 2',
}

async function fixture(t, game) {
  const page = await browser.newPage({ viewport: { width: game ? 718 : 320, height: 820 } })
  t.after(() => page.close())
  page.setDefaultTimeout(5000)
  page.on('pageerror', error => assert.fail(error.message))
  await page.route('http://localhost:48093/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><div id="root"></div>' }))
  await page.addInitScript(() => {
    window.print = () => {
      window.parent.output = {
        html: document.body.innerHTML,
        title: document.title,
        css: document.head.innerText || document.head.textContent,
        height: document.querySelector('article').offsetHeight,
      }
      window.dispatchEvent(new Event('afterprint'))
    }
  })
  await page.goto('http://localhost:48093/')
  await page.addStyleTag({ content: css + '@page { margin: 10mm }' })
  await page.addScriptTag({ content: js })
  if (game) {
    await page.evaluate(data => window.show(data), game)
    await page.locator('article').first().waitFor()
    await page.emulateMedia({ media: 'print' })
  }
  return page
}

for (const [name, game, count] of [
  ['pregame', base, 3],
  ['max format', { ...base, periodCount: 8, bonusFouls: 10 }, 3],
  ['long names', { ...base, home: { ...base.home, name: 'W'.repeat(120) }, away: { ...base.away, name: 'W'.repeat(120) } }, 3],
  ['max labels', {
    ...base, league: 'W'.repeat(120), division: 'W'.repeat(120), venue: 'W'.repeat(120), season: 'W'.repeat(120),
    home: { ...base.home, name: 'W'.repeat(120) }, away: { ...base.away, name: 'W'.repeat(120) },
    periodCount: 8, bonusFouls: 10,
  }, 3],
  ['final', final, 1],
  ['final long', {
    ...final, league: 'W'.repeat(120), division: 'W'.repeat(120), venue: 'W'.repeat(120), season: 'W'.repeat(120),
    home: { ...final.home, name: 'W'.repeat(120) }, away: { ...final.away, name: 'W'.repeat(120) },
    bestPlayer: 'W'.repeat(161),
  }, 1],
  ['roster overflow', { ...base, home: { ...base.home, players: [...base.home.players, ...base.home.players] } }, 4],
  ['manual', { ...final, liveScored: false }, 1],
  ['forfeit', { ...final, forfeit: 'away' }, 1],
]) {
  test(name + ' prints without spill on Letter and A4', async t => {
    const page = await fixture(t, game)
    const sizes = await page.locator('article').evaluateAll(nodes => nodes.map(node => ({
      height: Math.ceil(node.getBoundingClientRect().height * 25.4 / 96),
      overflow: node.scrollWidth - node.clientWidth,
    })))
    assert.ok(sizes.every(s => s.height <= 259 && !s.overflow), JSON.stringify(sizes))
    for (const format of ['Letter', 'A4']) {
      const pdf = await page.pdf({ format })
      assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length, count, format)
    }
    if (name === 'forfeit' || name === 'manual') assert.equal(await page.locator('table').count(), 0)
    if (name === 'final') {
      assert.equal(await page.getByRole('rowheader', { name: 'Riverside player 0' }).count(), 1)
      assert.equal(await page.getByRole('rowheader', { name: 'Listed players total' }).count(), 2)
      assert.match(await page.locator('article').innerText(), /OT/)
    }
    if (process.env.SHOTCLOCK_SCREENSHOTS) {
      await page.locator('article').first().screenshot({ path: resolve(process.env.SHOTCLOCK_SCREENSHOTS, name + '.png') })
      if (count > 1)
        await page.locator('article').nth(1).screenshot({ path: resolve(process.env.SHOTCLOCK_SCREENSHOTS, name + '-running.png') })
    }
  })
}

test('mobile dialog refreshes permissions at print time and supports keyboard audience selection', async t => {
  const page = await fixture(t)
  const audiences = []
  await page.route('**/api/league/games/fixture/reports/scoresheet?*', route => {
    const query = new URL(route.request().url()).searchParams
    assert.equal(query.get('format'), audiences.length < 2 ? null : 'print')
    audiences.push(query.get('audience'))
    return route.fulfill({ json: { ...base, audience: query.get('audience') } })
  })
  await page.evaluate(() => window.show())
  const dialog = page.getByRole('dialog')
  await dialog.getByText('Riverside', { exact: true }).waitFor()
  assert.ok(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth))
  if (process.env.SHOTCLOCK_SCREENSHOTS) await page.screenshot({ path: resolve(process.env.SHOTCLOCK_SCREENSHOTS, 'dialog.png') })
  const radio = dialog.getByRole('radio', { name: 'Internal' })
  await radio.press('ArrowRight')
  await dialog.getByRole('checkbox').click()
  await dialog.getByRole('button', { name: 'Print / Save as PDF' }).click()
  await page.waitForFunction(() => window.output)
  const output = await page.evaluate(() => window.output)
  assert.match(output.css, /size:\s*portrait/)
  assert.ok(output.height > 800 && output.height < 980)
  assert.match(output.title, /Riverside vs Valley/)
  assert.doesNotMatch(output.html, /Print scoresheet|Add a continuation/)
  assert.doesNotMatch(output.html, /Riverside player/)
  assert.match(output.html, /OT10/)
  assert.deepEqual(audiences, ['internal', 'shareable', 'shareable'])
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  await page.locator('iframe').waitFor({ state: 'detached' })
})

test('a denied recheck blocks printing the previously visible game', async t => {
  const page = await fixture(t)
  let allowed = true
  await page.route('**/api/league/games/fixture/reports/scoresheet?*', route => {
    if (!allowed) return route.fulfill({ status: 403, json: { error: 'Access revoked' } })
    allowed = false
    return route.fulfill({ json: final })
  })
  await page.evaluate(() => window.show())
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Print / Save as PDF' }).click()
  await dialog.getByText('Access revoked').waitFor()
  assert.equal(await page.evaluate(() => window.output), undefined)
})
