// With Playwright and esbuild on NODE_PATH, run node --test tests/season-reports.browser.mjs.
// Isolated synthetic organizer. All browser requests are served in memory.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const Excel = require('exceljs')
let browser, js, css
before(async () => {
  const entry = `
    import { createRoot } from 'react-dom/client'
    import { QueryClientProvider, QueryClient } from '@tanstack/react-query'
    import { ReportExport } from './components/report-export'
    import { PlayerStatistics } from './components/player-statistics'
    const kind = location.pathname.slice(1)
    createRoot(document.getElementById('root')).render(
      <QueryClientProvider client={new QueryClient()}>
        {kind === 'players' ? <PlayerStatistics /> : <ReportExport kind={kind} seasonId="s" />}
      </QueryClientProvider>
    )
  `
  const fixture = `
    const division = { id:'d', name:'Open' }, season = {id:'s', name:'Summer', status:'active'}
    export function useWorkspace() {
      return {
        organization:{role:'admin'}, organizations:{},
        league:{name:'Metro',time_zone:'Asia/Manila',published_at:'2026-12-01'}, leagues:{},
        season, seasons:{data:[season]}, division, divisions:{data:[division]},
      }
    }`
  const { outputFiles } = await require('esbuild').build({
    stdin: { contents: entry, resolveDir: process.cwd(), loader: 'tsx' },
    write: false, bundle: true, jsx: 'automatic', outdir: 'fixture',
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{
      name: 'season-report-fixture',
      setup(build) {
        build.onResolve({ filter: /^next\/link$|components\/workspace-context$/ }, ({ path }) => ({ path, namespace: 'fake' }))
        build.onLoad({ filter: /.*/, namespace: 'fake' }, ({ path }) => ({ contents: path === 'next/link' ? 'export default "a"' : fixture }))
      },
    }],
  })
  js = outputFiles.find(file => file.path.endsWith('.js')).text
  const from = resolve('app/globals.css')
  const source = readFileSync(from, 'utf8').replace('@import "tailwindcss";', '@import "tailwindcss" source(none); @source "../components";')
  css = (await require('postcss')([require('@tailwindcss/postcss')()]).process(source, { from })).css
  browser = await chromium.launch()
})
after(async () => { await browser?.close() })

const role = (page, name) => page.getByRole('button', { name, exact: true })
const screenshot = async (page, name) => {
  if (process.env.SHOTCLOCK_SCREENSHOTS) {
    await page.screenshot({ path: resolve(process.env.SHOTCLOCK_SCREENSHOTS, name + '.png'), animations: 'disabled' })
  }
}
const info = { league: 'Metro', season: 'Summer', timeZone: 'Asia/Manila', generatedAt: '2026-12-19T00:00:00Z' }
async function load(t, kind, width, reply) {
  const page = await browser.newPage({ viewport: { width, height: 800 } })
  t.after(() => page.close())
  page.setDefaultTimeout(4500)
  const requests = []
  await page.route('**/*', route => {
    const { pathname, searchParams } = new URL(route.request().url())
    if (pathname === '/' + kind) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="en"><body><div id="root"></div></body></html>' })
    if (pathname.endsWith('/teams')) return route.fulfill({ json: [{ id: 't', name: 'Owls' }] })
    if (!pathname.includes('/reports/')) return route.abort()
    const params = Object.fromEntries(searchParams)
    requests.push(params)
    const rows = reply(params)
    return rows ? route.fulfill({ json: { ...info, audience: params.audience, rows } })
      : route.fulfill({ status: 403, json: { error: 'Permission changed.' } })
  })
  await page.goto('http://localhost:49083/' + kind)
  await page.addStyleTag({ content: css })
  await page.addScriptTag({ content: js })
  return { page, requests }
}

test('phone table sorts before paging, filters by team, then rechecks download permission', async t => {
  const { page, requests } = await load(t, 'players', 320, ({ audience, format }) => {
    const shared = audience === 'shareable'
    if (format) return null
    return Array.from({ length: shared ? 1 : 12 }, (_, i) => {
      const totals = { points: i * 2, rebounds: 0, assists: 0, steals: 0, blocks: 0, turnovers: 0, fouls: 0 }
      return { name: shared ? 'Published Player' : 'Athlete ' + i, division: 'Open', team: 'Owls', jersey: i, games: 2, totals, perGame: { ...totals, points: i } }
    })
  })
  const first = page.getByRole('rowheader').first()
  await first.waitFor()
  await screenshot(page, 'statistics-phone')
  await page.setViewportSize({ width: 1200, height: 800 })
  await screenshot(page, 'statistics-wide')
  await page.setViewportSize({ width: 320, height: 800 })
  assert.match(await first.textContent(), /Athlete 11/)
  assert.ok(await page.locator('tbody tr:first-child td').nth(2).evaluate(el => el.getBoundingClientRect().right <= innerWidth))
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await role(page, 'Next page').click()
  assert.match(await first.textContent(), /Athlete 1#/)
  await role(page, 'Per game').click()
  assert.equal(await page.locator('tbody tr:first-child td').nth(2).textContent(), '11.0')
  await page.getByRole('button', { name: /^Player$/ }).click()
  assert.match(await first.textContent(), /Athlete 0#/)
  await page.getByRole('combobox', { name: 'Team' }).selectOption('t')
  await role(page, 'Export').click()
  await page.getByText('12 players in report').waitFor()
  await screenshot(page, 'export-phone')
  const dialog = page.getByRole('dialog')
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  await dialog.getByText('Shareable', { exact: true }).click()
  await dialog.getByText('Published Player').waitFor()
  assert.doesNotMatch(await dialog.textContent(), /Athlete/)
  await role(page, 'Download Excel').click()
  await dialog.getByText('Permission changed.').waitFor()
  assert.deepEqual(requests.find(r => r.format), { audience: 'shareable', teamId: 't', divisionId: 'd', format: 'xlsx' })
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await role(page, 'Export').evaluate(el => el === document.activeElement), true)
})

test('schedule CSV uses full day boundaries and freshly confirmed results', async t => {
  const { page, requests } = await load(t, 'schedule', 1280, ({ format }) => [{
    home: format ? 'Final Team' : 'Preview Team', away: 'Hawks', stage: 'Final', scheduledAt: '2026-12-19T04:00:00Z',
    status: 'completed', division: 'Open', venue: null, homeScore: 55, awayScore: 44, forfeit: null,
  }])
  await role(page, 'Export').click()
  await page.getByLabel('From', { exact: true }).fill('2026-12-19')
  await page.getByLabel('Through', { exact: true }).fill('2026-12-18')
  await page.getByRole('alert').waitFor()
  assert.ok(await role(page, 'Download Excel').isDisabled())
  await page.getByLabel('Through', { exact: true }).fill('2026-12-19')
  await page.getByText('CSV', { exact: true }).click()
  await page.getByText('1 game in report').waitFor()
  await screenshot(page, 'export-wide')
  const download = page.waitForEvent('download')
  await role(page, 'Download CSV').click()
  const text = readFileSync(await (await download).path(), 'utf8')
  assert.match(text, /Final Team/)
  assert.match(text, /Internal use only/)
  assert.doesNotMatch(text, /Preview Team/)
  assert.deepEqual(requests.at(-1), { audience: 'internal', format: 'csv', from: '2026-12-18T16:00:00.000Z', to: '2026-12-19T16:00:00.000Z' })
})

test('standings download separate worksheets and print a table for each division', async t => {
  const { page, requests } = await load(t, 'standings', 1280, () => ['18U', 'Open'].map(division => ({
    division, team: 'Owls', rank: 1, games: 1, wins: 1, losses: 0, winPct: 100, pointsFor: 40, pointsAgainst: 30, pointDifference: 10,
  })))
  await role(page, 'Export').click()
  const download = page.waitForEvent('download')
  await role(page, 'Download Excel').click()
  const workbook = new Excel.Workbook()
  await workbook.xlsx.readFile(await (await download).path())
  assert.deepEqual(workbook.worksheets.map(sheet => sheet.name), ['18U', 'Open'])
  await role(page, 'Export').click()
  await page.getByText('Print / PDF', { exact: true }).click()
  await page.evaluate(() => {
    new MutationObserver(() => {
      const frame = document.querySelector('iframe')
      if (frame) frame.contentWindow.print = () => {
        window.sections = Array.from(frame.contentDocument.querySelectorAll('table'), table => table.textContent)
      }
    }).observe(document.body, { childList: true })
  })
  await role(page, 'Print / Save as PDF').click()
  await page.waitForFunction(() => window.sections)
  const sections = await page.evaluate(() => window.sections)
  assert.equal(sections.length, 2)
  assert.match(sections[0], /18U/)
  assert.match(sections[1], /Open/)
  assert.equal(requests.at(-1).format, 'print')
})
