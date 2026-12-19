import type { ScoreSheet, SheetPlayer } from './phase6'

type Players = { home: SheetPlayer[]; away: SheetPlayer[] }
type Page =
  | ({ kind: 'roster' } & Players)
  | { kind: 'running'; periods: number[]; extra: boolean }
  | ({ kind: 'result'; periods: ScoreSheet['periodScores'] } & Players)

export function winningSide({ home, away, forfeit }: ScoreSheet) {
  if (forfeit) return forfeit === 'home' ? 'away' : 'home'
  if (home.score == null || away.score == null || home.score === away.score) return null
  return home.score > away.score ? 'home' : 'away'
}

// A normal name occupies one writing line. Allow extra height for wrapped names
// without shrinking the other players' jersey, participation or foul boxes.
const lines = (player: SheetPlayer, chars = 36) => Math.max(1, Math.ceil(player.name.length / chars))
export function blankLines(players: SheetPlayer[]) {
  return 14 - players.reduce((sum, player) => sum + lines(player), 0)
}

function playerGroups(players: SheetPlayer[], pregame: boolean) {
  const groups: SheetPlayer[][] = []
  let left = 0
  for (const player of players) {
    const height = lines(player, pregame ? 36 : 24)
    if (height > left) {
      groups.push([])
      left = pregame ? 14 : 12
    }
    groups[groups.length - 1].push(player)
    left -= height
  }
  return groups
}

export function runningColumns(extra: boolean) {
  return Array.from({ length: 6 }, (_, column) =>
    Array.from({ length: 24 }, (_, row) => (extra ? 144 : 0) + column * 24 + row + 1))
}

export function scoresheetPages(game: ScoreSheet, continuation: boolean): Page[] {
  const pregame = game.type === 'pregame'
  if (!pregame && (!game.liveScored || game.forfeit)) {
    return [{ kind: 'result', periods: [], home: [], away: [] }]
  }
  const blank = pregame && game.audience === 'shareable'
  const home = playerGroups(blank ? [] : game.home.players, pregame)
  const away = playerGroups(blank ? [] : game.away.players, pregame)
  const pages: Page[] = []
  const count = Math.max(1, home.length, away.length, pregame ? 0 : Math.ceil(game.periodScores.length / 10))
  for (let i = 0; i < count; i++) {
    const players = { home: home[i] ?? [], away: away[i] ?? [] }
    pages.push(pregame
      ? { kind: 'roster', ...players }
      : { kind: 'result', ...players, periods: game.periodScores.slice(i * 10, i * 10 + 10) })
  }
  if (pregame) {
    const periods = Array.from({ length: game.periodCount + 2 }, (_, i) => i + 1)
    pages.push({ kind: 'running', periods, extra: false })
    if (continuation) {
      pages.push({ kind: 'running', periods: Array.from({ length: 8 }, (_, i) => periods.length + i + 1), extra: true })
    }
  }
  return pages
}
