import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const source = readFileSync(new URL('../components/final-box-score.tsx', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  fileName: 'final-box-score.tsx', compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  },
})
const exports = {}
runInNewContext(outputText, {
  exports,
  require: name => {
    if (name === '@/components/live-box-score') return {
      PlayerTable: ({ team }) => team.players.map(player => player.name).join(' '),
      LineScore: () => 'Period totals',
    }
    if (name === '@/components/scoring-workspace') return { sideColor: {} }
    if (name === '@/lib/season-overview') return { stageLabel: () => 'League game' }
    if (name.startsWith('@/components/ui/')) return new Proxy({}, { get: () => 'div' })
    if (name.startsWith('@/') || name.endsWith('.css')) return {}
    return require(name)
  },
})
const player = { name: 'Recorded appearance', participation: 'played', points: 0, assists: 0, fouls: 0, rebounds: 0, steals: 0, blocks: 0, turnovers: 0 }
const view = {
  status: 'completed', period: 4, format: { periodCount: 4 }, periodScores: [{}],
  home: { name: 'Home', score: 0, players: [player] }, away: { name: 'Away', score: 0, players: [] },
}
const render = changes => renderToStaticMarkup(createElement(exports.FinalBoxScore, { view: { ...view, ...changes } }))

test('the organizer sees the result without synthetic player lines or period totals', () => {
  const manual = render({ live: false, finalScore: { home: 75, away: 80 } })
  assert.match(manual, />75</)
  assert.match(manual, />80</)
  assert.match(manual, /entered manually/)
  const forfeited = render({ live: false, finalScore: { home: 0, away: 20 }, forfeit: 'home' })
  assert.match(forfeited, /Away won by forfeit/)
  assert.match(forfeited, />20</)
  for (const html of [manual, forfeited]) assert.doesNotMatch(html, /Recorded appearance|Period totals|Team stats/)
})

test('a live-scored final retains zero-stat player appearances', () => {
  const result = render({ live: true, home: { ...view.home, score: 5 }, finalScore: { home: 5, away: 0 } })
  assert.match(result, /Recorded appearance/)
  assert.match(result, /Period totals/)
})
