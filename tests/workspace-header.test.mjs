import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import vm from 'node:vm'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

const require = createRequire(import.meta.url)
function load(file, mocks = {}) {
  const source = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  })
  const exports = {}
  vm.runInThisContext(`(function (exports, require) { ${outputText}\n})`)(exports, name => mocks[name] ?? require(name))
  return exports
}

const workspace = { organization: { id: 'club' }, leagues: {}, seasons: {} }
const { WorkspaceSwitcher } = load('components/workspace-switcher.tsx', {
  '@/components/workspace-context': { useWorkspace: () => workspace },
  '@/components/ui/select': load('components/ui/select.tsx'),
})

test('league and season labels stay complete in the accessible name and text when visually truncated', () => {
  const league = { id: 'l', name: 'Regional Championship ' + 'Conference'.repeat(10) }
  const season = { id: 's', name: 'Winter tournament ' + 'Conference'.repeat(10) }
  Object.assign(workspace, { league, season, leagues: { data: [league] }, seasons: { data: [season] } })
  const html = renderToStaticMarkup(createElement(WorkspaceSwitcher))
  for (const [label, item] of [['league', league], ['season', season]]) {
    assert.ok(html.includes(`aria-label="Workspace ${label}, ${item.name}"`))
    assert.ok(html.includes(`title="${item.name}"`))
    assert.ok(html.includes(`>${item.name}</span>`))
  }
  assert.equal(html.match(/class="[^"]*\btruncate\b[^"]*"/g)?.length, 2)
})

test('empty choices explain what to select and the switcher needs an active organization', () => {
  Object.assign(workspace, { league: undefined, season: undefined, leagues: { data: [] }, seasons: { data: [] } })
  const html = renderToStaticMarkup(createElement(WorkspaceSwitcher))
  assert.match(html, /No leagues/)
  assert.match(html, /Choose a league first/)
  workspace.organization = undefined
  assert.equal(renderToStaticMarkup(createElement(WorkspaceSwitcher)), '')
})
