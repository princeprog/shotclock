// Isolated Chromium tests. Put Playwright and esbuild on NODE_PATH.
// The parser and API are stubbed. No accounts, files on disk or services are required.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const server = 'http://localhost:48083'
const endpoint = '/api/league/seasons/summer/roster-imports'
const headers = ['Division', 'Team', 'First name', 'Last name', 'Date of birth', 'Jersey number', 'Position']
const makeRow = (n) => ['U18', 'Hawks', 'Jo', 'Ramos-' + n, '2010-05-01', String(n), 'PG']
const match = { name: 'Jo Ramos-2', dateOfBirth: '2010-05-01', id: 'player' }
const registration = { name: 'River Hawks', division: 'Open', id: 'river' }
let browser, js, css

before(async () => {
  const entry = `
    import { createRoot } from 'react-dom/client'
    import { QueryClientProvider, QueryClient } from '@tanstack/react-query'
    import { RosterImport } from './components/roster-import'
    const team = location.pathname === '/team' ? { seasonTeamId: 'team', teamName: 'Hawks' } : {}
    createRoot(document.getElementById('root')).render(
      <QueryClientProvider client={new QueryClient()}>
        <RosterImport seasonName="Summer tournament" seasonId="summer" {...team} />
      </QueryClientProvider>
    )
  `
  const { outputFiles } = await require('esbuild').build({
    stdin: { contents: entry, resolveDir: process.cwd(), loader: 'tsx' },
    bundle: true, write: false, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{
      name: 'synthetic-worksheet',
      setup(bundle) {
        bundle.onResolve({ filter: /lib\/roster-file$/ }, ({ path }) => ({ path, namespace: 'fixture' }))
        bundle.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `
          export async function readRosterFile(file) { return JSON.parse(await file.text()) }
          export async function downloadRosterTemplate(format, single) { window.template = { format, single } }
        ` }))
      },
    }],
  })
  js = outputFiles[0].text
  const from = resolve('app/globals.css')
  const source = readFileSync(from, 'utf8').replace('@import "tailwindcss";',
    '@import "tailwindcss" source(none); @source "../components/roster-import.tsx"; @source "../components/ui";')
  css = (await require('postcss')([require('@tailwindcss/postcss')()]).process(source, { from })).css
  browser = await chromium.launch({ headless: true })
})
after(async () => { await browser?.close() })

const button = (page, name) => page.getByRole('button', { name, exact: true })
async function fixture(t, { single = false, width = 1024, save, check } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 740 } })
  page.setDefaultTimeout(4000)
  const errors = []
  const previews = []
  const commits = []
  page.on('pageerror', err => errors.push(err.message))
  t.after(async () => { await page.close(); assert.deepEqual(errors, []) })
  await page.route('**/*', async route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (request.isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body:
      '<!doctype html><html lang="en"><link href="/style.css" rel="stylesheet"><body><div id="root"></div><script src="/wizard.js"></script>' })
    if (path === '/style.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (path === '/wizard.js') return route.fulfill({ contentType: 'text/javascript', body: js })
    if (path === endpoint + '/preview') {
      const body = request.postDataJSON()
      previews.push(body)
      const rows = body.rows.map(item => ({ row: item.row, matches: [], errors: [], action: 'create', ...check?.(item) }))
      return route.fulfill({ json: { revision: 'version-' + previews.length, teams: [registration], rows } })
    }
    if (path === endpoint) {
      commits.push(request.postDataJSON())
      return route.fulfill(save?.(commits.length) ?? { json: { created: 1, reused: 0, skipped: 0 } })
    }
    return route.abort()
  })
  await page.goto(server + (single ? '/team' : '/season'))
  await button(page, single ? 'Import players' : 'Import rosters').press('Enter')
  const upload = async (rows, sheets = []) => {
    await page.getByLabel('Roster spreadsheet').setInputFiles({
      name: 'synthetic.xlsx', mimeType: 'application/octet-stream',
      buffer: Buffer.from(JSON.stringify([{ name: 'Roster', rows }, ...sheets])),
    })
    await button(page, 'Review rows').waitFor()
  }
  return { page, previews, commits, upload }
}

let capture = 0
async function fits(page) {
  if (process.env.SHOTCLOCK_SCREENSHOTS) await page.screenshot({
    path: join(process.env.SHOTCLOCK_SCREENSHOTS, 'roster-' + page.viewportSize().width + '-' + (++capture) + '.png'),
  })
  const overflow = await page.getByRole('dialog').evaluate(dialog => {
    const bounds = dialog.getBoundingClientRect()
    const out = [dialog, ...dialog.querySelectorAll('div,fieldset,form,ol,li')].filter(el => el.scrollWidth > el.clientWidth + 1)
    return [bounds.left >= 0, bounds.right <= innerWidth, bounds.top >= 0, bounds.bottom <= innerHeight, out.map(el => el.className)]
  })
  assert.deepEqual(overflow, [true, true, true, true, []])
}

test('maps a worksheet, restores a row, resolves a match and retries a lost acknowledgement exactly once', async t => {
  const { page, upload, previews, commits } = await fixture(t, {
    width: 320,
    check: item => item.row === 3 ? { matches: [match], action: item.playerId ? 'reuse' : 'review' } : { action: 'skip' },
    save: attempt => attempt === 1 ? { status: 502, json: {} } : { json: { created: 0, reused: 1, skipped: 1 } },
  })
  const click = name => button(page, name).click()
  await fits(page)
  await click('CSV template')
  assert.deepEqual(await page.evaluate(() => window.template), { format: 'csv', single: false })
  await upload([headers], [{ name: 'Players', rows: [[...headers.slice(0, 2), 'Given', ...headers.slice(3)], [], makeRow(2), makeRow(3), makeRow(4)] }])
  await page.getByLabel('Worksheet').selectOption('1')
  await click('Review rows')
  await page.getByRole('alert').waitFor()
  await page.getByLabel('First name').selectOption('2')
  await fits(page)
  await click('Review rows')
  await click('Exclude row 4')
  await click('Restore row 4')
  await click('Exclude row 5')
  await click('Check rows')
  await page.getByText('Check match').waitFor()
  assert.deepEqual(previews[0].rows.map(item => item.row), [3, 4])
  await fits(page)
  await click('Edit row 3')
  await page.getByRole('radio', { name: /Use Jo Ramos-2/ }).check()
  await page.getByLabel('Registered team').selectOption('river')
  await fits(page)
  await click('Apply changes')
  await click('Check again')
  await click('Continue')
  await fits(page)
  await click('Confirm import')
  await click('Retry import')
  await page.getByText('Import complete').waitFor()
  assert.equal(commits.length, 2)
  assert.deepEqual(commits[0], commits[1])
  assert.equal(commits[0].revision, 'version-2')
  assert.match(commits[0].requestId, /^[a-f0-9-]{36}$/)
  assert.equal(commits[0].rows[0].seasonTeamId, 'river')
  assert.equal(commits[0].rows[0].playerId, 'player')
  assert.equal(commits[0].rows.length, 2)
  await click('Done')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await click('Import rosters')
  await page.getByLabel('Roster spreadsheet').waitFor()
})

test('locks a single team and requires fresh confirmation after a stale revision', async t => {
  const { page, upload, commits } = await fixture(t, {
    single: true, width: 768,
    save: n => n === 1 ? { status: 409, json: { error: 'Changed' } } : undefined,
  })
  await button(page, 'Excel template').click()
  assert.deepEqual(await page.evaluate(() => window.template), { format: 'xlsx', single: true })
  await upload([headers, makeRow(1)])
  await fits(page)
  await button(page, 'Review rows').click()
  await button(page, 'Check rows').click()
  await button(page, 'Continue').click()
  await button(page, 'Confirm import').click()
  await page.getByRole('alert').waitFor()
  assert.equal(commits.length, 1)
  assert.equal(commits[0].seasonTeamId, 'team')
  assert.equal(commits[0].rows[0].team, '')
  assert.equal(commits[0].rows[0].division, '')
  await button(page, 'Continue').click()
  await button(page, 'Confirm import').click()
  await page.getByText('Import complete').waitFor()
  assert.notEqual(commits[1].requestId, commits[0].requestId)
  assert.equal(commits[1].revision, 'version-2')
})

test('paginates, corrects row errors, explicitly creates a different person and guards dismissal', async t => {
  const { page, previews, upload } = await fixture(t, {
    width: 1440,
    check: item => item.row === 12 && !item.createNew ? { matches: [match], action: 'error', errors: ['Choose a valid position.'] } : {},
  })
  const click = name => button(page, name).click()
  await upload([headers, ...Array.from({ length: 11 }, (_, i) => makeRow(i))])
  await click('Review rows')
  await click('Check rows')
  await page.getByText(/1 row needs attention/).waitFor()
  assert.equal(await page.getByLabel('Filter rows').inputValue(), 'issues')
  await page.getByLabel('Filter rows').selectOption('all')
  await fits(page)
  await click('Next page')
  await fits(page)
  await page.keyboard.press('Escape')
  await button(page, 'Keep working').waitFor()
  await button(page, 'Keep working').press('Enter')
  await click('Edit row 12')
  await page.getByLabel('Position', { exact: true }).fill('SG')
  await fits(page)
  await page.getByRole('radio', { name: 'Create a separate player' }).check()
  await click('Apply changes')
  await page.getByText('Page 2 of 2').waitFor()
  await click('Check again')
  await click('Continue')
  assert.equal(previews[1].rows[10].position, 'SG')
  assert.equal(previews[1].rows[10].createNew, true)
  await click('Back')
  await click('Back')
  await click('Remap columns')
  await button(page, 'Review rows').waitFor()
})

test('shows 10 of 1,000 rows and preserves a reviewed request when rate limited', async t => {
  const { page, previews, upload, commits } = await fixture(t, {
    save: n => n === 1 ? { status: 429, headers: { 'Retry-After': '1' }, json: {} }
      : { json: { created: 999, reused: 0, skipped: 0 } },
  })
  const click = name => button(page, name).click()
  await upload([headers, ...Array.from({ length: 1000 }, (_, i) => makeRow(i))])
  await click('Review rows')
  await page.getByText('Page 1 of 100').waitFor()
  assert.equal(await page.getByRole('listitem').count(), 10)
  await fits(page)
  await click('Check rows')
  await button(page, 'Continue').waitFor()
  await click('Exclude row 8')
  await click('Check again')
  await click('Continue')
  assert.equal(previews[1].rows.length, 999)
  assert.ok(!previews[1].rows.some(item => item.row === 8))
  await click('Confirm import')
  await page.getByRole('alert').waitFor()
  await click('Confirm import')
  await page.getByText('Import complete').waitFor()
  assert.deepEqual(commits[0], commits[1])
})
