import type { LiveState } from './live-scoring'

export function unmarkedPlayers(view: LiveState) {
  if (view.period < view.format.periodCount || view.home.score === view.away.score) return []
  return [view.home, view.away].flatMap((team) => {
    const players = team.players.filter((player) => !player.participation || player.participation === 'unmarked')
    return players.length ? [{ team: team.name, players }] : []
  })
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
