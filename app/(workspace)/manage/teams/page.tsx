import { LeagueWorkspace } from '@/components/league-workspace'
import { readTeamFilters } from '@/lib/team-filter-links'

export default async function TeamsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <LeagueWorkspace section="teams" initialTeamFilters={readTeamFilters(await searchParams)} />
}
