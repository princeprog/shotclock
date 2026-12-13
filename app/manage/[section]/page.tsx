import { notFound, redirect } from 'next/navigation'
import { AuthenticatedShell } from '@/components/authenticated-shell'
import { LeagueWorkspace } from '@/components/league-workspace'
import { readTeamFilters } from '@/lib/team-filter-links'
import { isManagementSection } from '@/lib/workspace-navigation'

export default async function ManagePage({ params, searchParams }: { params: Promise<{ section: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { section } = await params
  if (section === 'organizations') redirect('/organizations')
  if (!isManagementSection(section)) notFound()
  return <AuthenticatedShell><LeagueWorkspace section={section} initialTeamFilters={readTeamFilters(await searchParams)} /></AuthenticatedShell>
}
