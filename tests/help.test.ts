import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { blockText, consoleHelp, consoleHelpSections, helpForPath, helpHref, inlineParts, searchHelp, type ConsoleGuide } from '../lib/help.ts'
import { helpArticles } from '../lib/help-articles.ts'

const bySlug = new Map(helpArticles.map((article) => [article.slug, article]))

function routeExists(href: string) {
  const path = href.split('#')[0]
  if (path.startsWith('/help/')) return bySlug.has(path.slice(6))
  return [`app/(workspace)${path}/page.tsx`, `app${path}/page.tsx`].some((file) => existsSync(new URL('../' + file.replace('//', '/'), import.meta.url)))
}

test('articles have unique addresses, complete sections and working links', () => {
  assert.equal(bySlug.size, helpArticles.length)
  for (const article of helpArticles) {
    assert.match(article.slug, /^[a-z0-9-]+$/)
    assert.ok(article.title && article.summary && article.audience.length && article.sections.length, article.slug)
    const ids = article.sections.map((section) => section.id)
    assert.equal(new Set(ids).size, ids.length, article.slug)
    for (const section of article.sections) {
      assert.ok(section.blocks.length, `${article.slug}#${section.id}`)
      for (const block of section.blocks) {
        const text = blockText(block)
        assert.ok(text.trim(), `${article.slug}#${section.id}`)
        assert.equal((text.match(/\*\*/g) ?? []).length % 2, 0, `Unbalanced bold in ${article.slug}#${section.id}`)
      }
    }
    for (const action of article.actions ?? []) assert.ok(routeExists(action.href), `${article.slug} links to ${action.href}`)
  }
})

test('every organizer and console page has contextual help that exists', () => {
  const pages = [
    '/', '/setup', '/manage/leagues', '/manage/seasons', '/manage/divisions', '/manage/teams', '/manage/rosters/3f0e8d1a-2b4c-4d6e-8f10-123456789abc',
    '/manage/venues', '/manage/games', '/manage/games/generate', '/manage/officials', '/manage/standings', '/manage/player-stats',
    '/manage/staff', '/manage/consent', '/manage/activity', '/account', '/scorekeeping',
    '/scorekeeping/games/3f0e8d1a-2b4c-4d6e-8f10-123456789abc', '/scorekeeping/games/3f0e8d1a-2b4c-4d6e-8f10-123456789abc/clock',
  ]
  for (const page of pages) {
    const help = helpForPath(page)
    assert.ok(help, page)
    const article = bySlug.get(help.slug)
    assert.ok(article, `${page} → ${help.slug}`)
    if (help.section) assert.ok(article.sections.some((section) => section.id === help.section), `${page} → ${helpHref(help)}`)
  }
  assert.equal(helpForPath('/scorekeeping/games/x/clock')?.slug, 'clock-control')
  assert.equal(helpForPath('/manage/unknown'), null)
  assert.equal(helpHref({ slug: 'faq', section: 'access' }), '/help/faq#access')
})

test('console quick help shows existing guide sections, starting with the quick reference', () => {
  for (const guide of Object.keys(consoleHelp) as ConsoleGuide[]) {
    const sections = consoleHelpSections(helpArticles, guide)
    assert.equal(sections.length, consoleHelp[guide].length, guide)
    assert.equal(sections[0].id, 'quick')
    assert.equal(new Set(sections.map((section) => section.title)).size, sections.length, guide)
  }
  assert.deepEqual(consoleHelpSections(helpArticles, 'clock-control')[0].blocks[0].type, 'keys')
})

test('search requires every term and points to the best section', () => {
  const imports = searchHelp(helpArticles, 'Import  ROSTER')
  assert.equal(imports[0].article.slug, 'teams-and-rosters')
  assert.equal(imports[0].section?.id, 'import')
  const timeouts = searchHelp(helpArticles, 'timeout').map((match) => match.article.slug)
  assert.ok(timeouts.indexOf('clock-control') !== -1 && timeouts.indexOf('scorekeeping') !== -1)
  assert.equal(searchHelp(helpArticles, 'shot clock')[0].article.slug, 'clock-control')
  assert.equal(searchHelp(helpArticles, 'wifi hotspot')[0].article.slug, 'game-day')
  assert.deepEqual(searchHelp(helpArticles, 'timeout xyzzy'), [])
  assert.deepEqual(searchHelp(helpArticles, '  a '), [])
})

test('bold markers name on-screen labels without leaking asterisks', () => {
  assert.deepEqual(inlineParts('Select **Start game**, then **Finish game**.'), [
    { text: 'Select ', strong: false },
    { text: 'Start game', strong: true },
    { text: ', then ', strong: false },
    { text: 'Finish game', strong: true },
    { text: '.', strong: false },
  ])
  assert.deepEqual(inlineParts('Plain text'), [{ text: 'Plain text', strong: false }])
})
