import { zonedDate } from './league-time.ts'

// Data from GET /league/seasons/:id/dashboard, the season-wide summary behind the Overview page.
export type OverviewGame = {
  id: string
  division_id: string
  division_name: string
  home_name: string
  away_name: string
  home_season_team_id: string | null
  away_season_team_id: string | null
  scheduled_at: string | null
  venue_name: string | null
  status: 'scheduled' | 'live' | 'completed'
  stage: 'preliminary' | 'quarterfinal' | 'semifinal' | 'final' | 'third_place'
  home_score: number | null
  away_score: number | null
  forfeited_by_season_team_id: string | null
  live_home_score?: number | null
  live_away_score?: number | null
}
export type OverviewStanding = { id: string; name: string; wins: number; losses: number; pointDifference: number }
export type PlayoffStatus = { stage: 'waiting' | 'quarterfinals' | 'semifinals' | 'final' | 'complete'; nextGame: OverviewGame | null; champion: string | null }
export type OverviewDivision = {
  id: string
  name: string
  teams: number
  players: number
  games: number
  completedGames: number
  scheduled: boolean
  playoffs: PlayoffStatus | null
  standings: OverviewStanding[]
}
export type SeasonOverviewData = {
  totals: { divisions: number; teams: number; players: number; venues: number; games: number; completedGames: number }
  live: OverviewGame[]
  upcoming: OverviewGame[]
  awaitingResults: { count: number; games: OverviewGame[] }
  recent: OverviewGame[]
  shortRosters: { count: number; teams: { seasonTeamId: string; name: string; divisionName: string; players: number }[] }
  divisions: OverviewDivision[]
}

export type AttentionItem = { key: 'scores' | 'schedule' | 'rosters' | 'venues'; title: string; detail?: string; href: string; action?: string }
export type SetupStep = { key: 'divisions' | 'teams' | 'venues' | 'schedule' | 'activate'; title: string; detail: string; href: string; action: string; done: boolean }

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

// Divisions with at least two teams and no games yet; these are the ones Generate schedule can fill.
function unscheduledDivisions(data: SeasonOverviewData) {
  return data.divisions.filter((division) => division.teams >= 2 && !division.scheduled)
}

// The Overview lists this many missing scores to record in place. Games has the rest.
export const scoresListed = 3

// What an organizer should act on in a started season, most urgent first. Divisions are named only when there are several.
export function buildAttentionItems(data: SeasonOverviewData, leagueName: string): AttentionItem[] {
  const items: AttentionItem[] = []
  const several = data.divisions.length > 1
  const { count: scores } = data.awaitingResults
  if (scores) items.push({ key: 'scores', title: `${plural(scores, 'game needs', 'games need')} a final score`, href: '/manage/games', action: scores > scoresListed ? `${scores - scoresListed} more in Games` : undefined })
  const unscheduled = unscheduledDivisions(data)
  if (unscheduled.length) items.push({ key: 'schedule', title: several ? `${plural(unscheduled.length, 'division has', 'divisions have')} no schedule` : 'No games scheduled yet', detail: several ? unscheduled.map((division) => division.name).join(', ') : undefined, href: '/manage/games/generate', action: 'Generate schedule' })
  const { count: shortRosters, teams } = data.shortRosters
  if (shortRosters) items.push({ key: 'rosters', title: `${plural(shortRosters, 'team has', 'teams have')} fewer than 5 players`, detail: teams.map((team) => several ? `${team.name} (${team.divisionName})` : team.name).join(', ') + (shortRosters > teams.length ? ', and more' : ''), href: '/manage/teams', action: 'Manage rosters' })
  if (!data.totals.venues) items.push({ key: 'venues', title: `No venues for ${leagueName}`, detail: 'Games need a venue before they can be scheduled.', href: '/manage/venues', action: 'Add a venue' })
  return items
}

// The steps that take a draft season to its start. A step is done when the season already meets it.
export function buildSetupSteps(data: SeasonOverviewData, startDate: string | null, today: string): SetupStep[] {
  const { divisions, totals } = data
  const ready = divisions.filter((division) => division.teams >= 2)
  const started = !!startDate && startDate <= today
  return [
    { key: 'divisions', title: 'Add divisions', detail: totals.divisions ? plural(totals.divisions, 'division', 'divisions') : 'Group teams by age or level.', href: '/manage/divisions', action: 'Manage divisions', done: totals.divisions > 0 },
    { key: 'teams', title: 'Register teams and rosters', detail: totals.teams ? `${plural(totals.teams, 'team', 'teams')} · ${plural(totals.players, 'player', 'players')}` : 'Each division needs at least two teams.', href: '/manage/teams', action: 'Manage teams', done: divisions.length > 0 && divisions.every((division) => division.teams >= 2) && data.shortRosters.count === 0 },
    { key: 'venues', title: 'Add venues', detail: totals.venues ? plural(totals.venues, 'venue', 'venues') : 'Add the courts where games are played.', href: '/manage/venues', action: 'Manage venues', done: totals.venues > 0 },
    { key: 'schedule', title: 'Generate the schedule', detail: totals.games ? plural(totals.games, 'game', 'games') + ' scheduled' : 'Create each division’s round robin and playoffs.', href: '/manage/games/generate', action: 'Generate schedule', done: ready.length > 0 && ready.every((division) => division.scheduled) },
    { key: 'activate', title: 'Start the season', detail: started ? 'The start date has passed. Start the season to record scores.' : 'Start the season to begin recording scores.', href: '/manage/seasons', action: 'Open seasons', done: false },
  ]
}

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
function nextDate(date: string) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
}

// Labels a league-zone calendar date as Today, Tomorrow, or a short date such as "Sat, Dec 6".
export function dayLabel(date: string, today: string) {
  if (date === today) return 'Today'
  if (date === nextDate(today)) return 'Tomorrow'
  return dayFormat.format(new Date(`${date}T12:00:00Z`))
}

// Groups games under their league-zone calendar day, keeping the given order.
export function groupGamesByDay<T extends { scheduled_at: string | null }>(games: T[], timeZone: string | null | undefined, today: string) {
  const groups: { key: string; label: string; games: T[] }[] = []
  for (const game of games) {
    const key = game.scheduled_at ? zonedDate(game.scheduled_at, timeZone) : 'unscheduled'
    let group = groups.find((item) => item.key === key)
    if (!group) {
      group = { key, label: key === 'unscheduled' ? 'Date not scheduled' : dayLabel(key, today), games: [] }
      groups.push(group)
    }
    group.games.push(game)
  }
  return groups
}

// How far a schedule has got, such as "12 of 28 games played". Null while there are no games.
export function gamesProgress({ games, completedGames }: { games: number; completedGames: number }) {
  if (!games) return null
  if (!completedGames) return `${plural(games, 'game', 'games')} scheduled`
  return completedGames < games ? `${completedGames} of ${games} games played` : `${plural(games, 'game', 'games')} played`
}

// A division's playoff round or champion. Null when it has no playoffs or its round robin is still being played.
export function playoffProgress({ playoffs }: OverviewDivision) {
  if (!playoffs || playoffs.stage === 'waiting') return null
  if (playoffs.champion) return `Champion: ${playoffs.champion}`
  return { quarterfinals: 'Playoffs: quarterfinals', semifinals: 'Playoffs: semifinals', final: 'Playoffs: championship', complete: 'Playoffs complete' }[playoffs.stage]
}

// Every team is 0–0 until the first result, so the order means nothing before then.
export function hasStandings(division: OverviewDivision) {
  return division.standings.some((row) => row.wins + row.losses > 0)
}

// Who won a division: its playoff champion, or the team in first place when it had no playoffs.
export function divisionWinner(division: OverviewDivision) {
  if (division.playoffs?.champion) return { name: division.playoffs.champion, label: 'Champion' }
  return hasStandings(division) ? { name: division.standings[0].name, label: 'First place' } : null
}

export function stageLabel(stage: OverviewGame['stage']) {
  return { preliminary: null, quarterfinal: 'Quarterfinal', semifinal: 'Semifinal', final: 'Championship', third_place: 'Third place' }[stage]
}

