export const officialRoles = ['scorekeeper', 'statistician', 'timekeeper'] as const
export type OfficialRole = typeof officialRoles[number]
export type LeagueRole = OfficialRole | 'owner' | 'admin'
export type GamePermissions = { score: boolean; clock: boolean; displays: boolean; reopen: boolean }
export const roleLabel = { owner: 'Owner', admin: 'Admin', scorekeeper: 'Scorekeeper', statistician: 'Statistician', timekeeper: 'Timekeeper' }
export const roleDescription = {
  scorekeeper: 'Manage scoring, player statistics, clocks and spectator displays.',
  statistician: 'Start games, record player stats, advance periods and finalize scores.',
  timekeeper: 'Operate clocks, possession, the buzzer and spectator displays.',
}
export function gameAction(p: GamePermissions, live: boolean, mode?: string | null) {
  if (p.score) return 'score'
  if (!p.clock) return 'unavailable'
  if (!live) return 'waiting'
  return mode === 'game' || mode === 'both' ? 'clock' : 'untimed'
}
