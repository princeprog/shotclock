import { LeagueWorkspace } from '@/components/league-workspace'
import { readTeamFilters } from '@/lib/team-filter-links'

export default async function TeamsPage({ searchParams }: PageProps<'/manage/teams'>) {
  return <LeagueWorkspace section="teams" initialTeamFilters={readTeamFilters(await searchParams)} />
}
