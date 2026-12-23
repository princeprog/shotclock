export const setupStepKeys = ['organization', 'league', 'season', 'divisions', 'venues', 'teams', 'schedule', 'officials'] as const
export type SetupStepKey = typeof setupStepKeys[number]
export type SetupAction = 'start' | 'dismiss' | 'resume' | 'complete'
export type SetupStepStatus = 'done' | 'current' | 'upcoming' | 'locked'

// GET /league/organizations/:id/setup. The API decides when each step is done and unlocked.
export type OrganizationSetupData = {
  organization: { id: string; name: string }
  state: { startedAt: string | null; dismissedAt: string | null; completedAt: string | null }
  league: { id: string; name: string; timeZone: string | null } | null
  season: { id: string; name: string; status: 'draft' | 'active' | 'completed' } | null
  venues: number
  officials: number
  games: number
  divisions: { id: string; name: string; teams: number; scheduled: boolean }[]
  steps: { key: SetupStepKey; done: boolean; unlocked: boolean }[]
}

export const setupStepCopy: Record<SetupStepKey, { label: string; title: string; description: string; requires: string }> = {
  organization: { label: 'Organization', title: 'Confirm your organization', description: 'Check the name officials will see in their invitations.', requires: '' },
  league: { label: 'League', title: 'Create your first league', description: 'Name the league and add where it plays.', requires: '' },
  season: { label: 'Season', title: 'Add a season', description: 'A season holds your teams, games and standings.', requires: 'Create a league first' },
  divisions: { label: 'Divisions', title: 'Set up divisions', description: 'Every season starts with an Open division for all ages. Add age groups if your league needs them.', requires: 'Add a season first' },
  venues: { label: 'Venues', title: 'Add venues', description: 'Add the courts where games are played. The schedule assigns games to them.', requires: 'Create a league first' },
  teams: { label: 'Teams', title: 'Register teams', description: 'Register at least two teams in a division so they can play each other.', requires: 'Add a season first' },
  schedule: { label: 'Schedule', title: 'Generate the schedule', description: 'Create each division’s round robin and, if you want, its playoffs.', requires: 'Register teams and add a venue first' },
  officials: { label: 'Officials', title: 'Invite game officials', description: 'Invite the scorekeepers, statisticians and timekeepers who run your games.', requires: 'Create a league first' },
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

// A one-line summary of what a finished step created, shown in the step list and on its panel.
export function setupStepSummary(key: SetupStepKey, data: OrganizationSetupData) {
  const teams = data.divisions.reduce((sum, division) => sum + division.teams, 0)
  switch (key) {
    case 'organization': return data.organization.name
    case 'league': return data.league?.name ?? ''
    case 'season': return data.season?.name ?? ''
    case 'divisions': return plural(data.divisions.length, 'division', 'divisions')
    case 'venues': return plural(data.venues, 'venue', 'venues')
    case 'teams': return plural(teams, 'team registered', 'teams registered')
    case 'schedule': return data.games ? plural(data.games, 'game scheduled', 'games scheduled') : 'Schedule saved'
    case 'officials': return plural(data.officials, 'official invited', 'officials invited')
  }
}

export function isSetupStep(value: string | null | undefined): value is SetupStepKey {
  return !!value && (setupStepKeys as readonly string[]).includes(value)
}

// The step to resume on: the first open step that can be started, otherwise the first open step.
export function nextSetupStep(data: OrganizationSetupData): SetupStepKey | null {
  return (data.steps.find((step) => !step.done && step.unlocked) ?? data.steps.find((step) => !step.done))?.key ?? null
}

// The step to show after continuing or skipping: the next open step further along that can be started.
// It never goes back, so skipped steps don't come around again. Null means the end, where the leftovers are listed.
export function setupStepAfter(data: OrganizationSetupData, current: SetupStepKey): SetupStepKey | null {
  return data.steps.slice(setupStepKeys.indexOf(current) + 1).find((step) => !step.done && step.unlocked)?.key ?? null
}

export function setupView(data: OrganizationSetupData) {
  const next = nextSetupStep(data)
  const steps = data.steps.map((step, index) => {
    const status: SetupStepStatus = step.done ? 'done' : step.key === next ? 'current' : step.unlocked ? 'upcoming' : 'locked'
    return { ...step, ...setupStepCopy[step.key], number: index + 1, status, summary: step.done ? setupStepSummary(step.key, data) : '' }
  })
  const done = steps.filter((step) => step.done).length
  const completed = !!data.state.completedAt
  return {
    steps, done, total: steps.length, next, ready: done === steps.length, completed,
    // Setup shows in the sidebar and on Overview until it is finished or skipped.
    active: !completed && !data.state.dismissedAt,
    dismissed: !completed && !!data.state.dismissedAt,
  }
}
