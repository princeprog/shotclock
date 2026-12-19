// Run with Playwright and esbuild on NODE_PATH. The two pages share one synthetic origin.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { before, after, test } from 'node:test'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const pending = { userId: 'owner', termsVersion: 'terms1', noticeVersion: 'notice1', acceptedAt: null }
const saved = { ...pending, acceptedAt: '2026-12-19T00:00:00Z' }
let browser, script

before(async () => {
  const stubs = {
    'next/link': 'export default "a"',
    'next/navigation': 'const router = { refresh: () => window.refreshes++ }; export const useRouter = () => router',
    '@/components/auth-layout': 'export const AuthLayout = ({children}) => children',
    '@/components/session-actions': 'export const SignOut = () => null',
    '@/lib/league-website': 'export const websiteUrl = () => "https://example.test"',
  }
  const { outputFiles } = await require('esbuild').build({
    stdin: {
      contents: `
        import { createRoot } from 'react-dom/client'
        import { AppProviders } from './components/app-providers'
        import { TermsReview } from './components/terms-review'
        window.refreshes = 0
        const user = { id: 'owner', email: 'owner@example.test' }
        createRoot(document.querySelector('main')).render(
          <AppProviders><TermsReview user={user} acceptance={window.decision} /></AppProviders>
        )
      `, loader: 'tsx', resolveDir: process.cwd(),
    },
    jsx: 'automatic', bundle: true, write: false, define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{ name: 'fixture', setup(build) {
      build.onResolve({ filter: /.*/ }, ({ path }) => stubs[path] ? { path, namespace: 'fixture' } : undefined)
      build.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({ contents: stubs[path] }))
    } }],
  })
  script = outputFiles[0].text
  browser = await chromium.launch()
})
after(async () => { await browser?.close() })

async function scenario(t, options = {}) {
  const context = await browser.newContext()
  t.after(() => context.close())
  const calls = []
  let record = options.initial ?? pending
  await context.route('https://app.example.test/**', async route => {
    if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: '<main></main>' })
    assert.equal(new URL(route.request().url()).pathname, '/api/privacy/acceptance')
    const method = route.request().method()
    calls.push(method)
    if (method === 'POST') {
      const data = route.request().postDataJSON()
      assert.ok(data.acceptTerms && data.acknowledgeNotice)
      record = options.record ?? saved
      if (options.dropResponse) return route.abort()
    }
    return route.fulfill({ json: record })
  })
  async function open(decision = pending) {
    const page = await context.newPage()
    page.setDefaultTimeout(3500)
    await page.goto('https://app.example.test/')
    await page.evaluate(data => { window.decision = data }, decision)
    await page.addScriptTag({ content: script })
    await page.getByRole('heading').waitFor()
    return page
  }
  return { open, calls }
}

async function confirm(page) {
  await page.locator('#terms').check()
  await page.locator('#notice').check()
  await page.getByRole('button', { name: 'Confirm and continue' }).click()
}

test('one confirmation updates a second open review without resubmitting', async t => {
  const { open, calls } = await scenario(t)
  const first = await open()
  const second = await open()
  await confirm(first)
  await first.waitForFunction(() => window.refreshes === 1)
  await second.waitForFunction(() => window.refreshes === 1)
  assert.equal(calls.filter(method => method === 'POST').length, 1)
})

test('a lost response is checked against the saved decision before asking again', async t => {
  const { open, calls } = await scenario(t, { dropResponse: true })
  const page = await open()
  const other = await open()
  await confirm(page)
  await page.waitForFunction(() => window.refreshes === 1)
  await other.waitForFunction(() => window.refreshes === 1)
  assert.deepEqual(calls, ['POST', 'GET', 'GET'])
})

test('an unsaved decision stays open after an interrupted submission', async t => {
  const { open, calls } = await scenario(t, { dropResponse: true, record: pending })
  const page = await open()
  await confirm(page)
  await page.getByRole('alert').waitFor()
  assert.deepEqual(calls, ['POST', 'GET'])
  assert.equal(await page.evaluate(() => window.refreshes), 0)
  assert.ok(await page.locator('#terms').isChecked())
})

test('restoring an old page rechecks the account without submitting the form', async t => {
  const { open, calls } = await scenario(t, { initial: saved })
  const page = await open()
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  await page.waitForFunction(() => window.refreshes === 1)
  assert.deepEqual(calls, ['GET'])
})

test('an accepted version is read-only and performs no extra checks', async t => {
  const { open, calls } = await scenario(t)
  const page = await open(saved)
  assert.equal(await page.getByRole('checkbox').count(), 0)
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  assert.equal(await page.evaluate(() => window.refreshes), 0)
  assert.deepEqual(calls, [])
})
