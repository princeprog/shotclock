export type ImportRow = {
  row: number
  team: string
  division: string
  firstName: string
  lastName: string
  dateOfBirth: string
  position: string
  jerseyNumber: string
  seasonTeamId?: string
  playerId?: string
  createNew?: boolean
}
export type ImportBody = { rows: ImportRow[]; seasonTeamId?: string }
export type ImportCommit = ImportBody & { requestId: string; revision: string }
export type ImportReview = {
  revision: string
  teams: { id: string; name: string; division: string }[]
  rows: {
    row: number
    action: 'create' | 'reuse' | 'skip' | 'review' | 'error'
    errors: string[]
    seasonTeamId?: string
    matches: { id: string; name: string; dateOfBirth: string | null }[]
  }[]
}
export type ImportSummary = { created: number; reused: number; skipped: number }

export type Audience = 'internal' | 'shareable'
export type ReportKind = 'schedule' | 'standings' | 'player-stats'
export type ReportInfo = {
  league: string
  season: string
  timeZone: string
  generatedAt: string
  audience: Audience
}
export type StatLine = {
  points: number
  rebounds: number
  assists: number
  steals: number
  blocks: number
  turnovers: number
  fouls: number
}
export type PlayerStatRow = {
  name: string
  jersey: number | null
  division: string
  team: string
  games: number
  totals: StatLine
  perGame: StatLine
}
export type ScheduleRow = {
  division: string
  stage: string
  home: string
  away: string
  venue: string | null
  scheduledAt: string | null
  status: string
  homeScore: number | null
  awayScore: number | null
  forfeit: 'home' | 'away' | null
}
export type StandingRow = {
  division: string
  rank: number
  team: string
  games: number
  wins: number
  losses: number
  winPct: number
  pointsFor: number
  pointsAgainst: number
  pointDifference: number
}
export type SeasonReport<T> = ReportInfo & { rows: T[] }
export type SheetPlayer = {
  name: string
  jersey: number | null
  participation: string
  stats: StatLine | null
}
export type SheetTeam = {
  name: string
  score: number | null
  players: SheetPlayer[]
}
export type ScoreSheet = ReportInfo & {
  division: string
  stage: string
  venue: string | null
  scheduledAt: string | null
  type: 'pregame' | 'final'
  home: SheetTeam
  away: SheetTeam
  forfeit: 'home' | 'away' | null
  liveScored: boolean
  periodCount: number
  periodMinutes: number
  overtimeMinutes: number
  bonusFouls: number
  periodScores: { period: number; home: number; away: number }[]
  bestPlayer: string | null
}
