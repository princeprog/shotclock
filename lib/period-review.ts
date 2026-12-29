import { hasPlays, type LivePlayer, type LiveState } from './live-scoring.ts'

// The scorer's answers on the finish checklist, by roster ID.
export type PlayedTicks = Record<string, boolean>

// Players without a play that counts. Only the scorer knows whether they were on the court.
export function playersWithoutPlays(view: LiveState) {
  return (['home', 'away'] as const).flatMap((side) => {
    const players = view[side].players.filter((player) => !hasPlays(player))
    return players.length ? [{ side, team: view[side].name, players }] : []
  })
}

// Until the scorer answers, keep what was saved when the game was finished before.
export const isTicked = (ticks: PlayedTicks, player: LivePlayer) => ticks[player.rosterId] ?? player.participation === 'played'

export function tickedPlayers(view: LiveState, ticks: PlayedTicks) {
  return playersWithoutPlays(view).flatMap(({ players }) => players.filter((player) => isTicked(ticks, player)).map((player) => player.rosterId))
}

export function periodName(period: number, regulation: number) {
  if (period > regulation) return `Overtime ${period - regulation}`
  return `${regulation === 4 ? 'Quarter' : regulation === 2 ? 'Half' : 'Period'} ${period}`
}

export function periodTransition(period: number, regulation: number, home: number, away: number) {
  const final = period >= regulation && home !== away
  return {
    action: final ? 'finish' as const : 'period' as const,
    current: periodName(period, regulation),
    next: final ? 'Final score' : periodName(period + 1, regulation),
    button: final ? 'Finish game' : `End ${periodName(period, regulation).toLowerCase()}`,
    confirm: final ? 'Confirm final score' : `Start ${periodName(period + 1, regulation).toLowerCase()}`,
  }
}
