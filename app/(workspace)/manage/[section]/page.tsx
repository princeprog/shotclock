import { notFound } from 'next/navigation'
import { LeagueWorkspace } from '@/components/league-workspace'
import { readTeamFilters } from '@/lib/team-filter-links'
import { isManagementSection, sectionTitles } from '@/lib/workspace-navigation'

// Reject unknown sections before the authenticated layout can redirect to login.
export const dynamicParams = false
export function generateStaticParams() {
  return Object.keys(sectionTitles).map((section) => ({ section }))
}

export default async function ManagePage({ params, searchParams }: { params: Promise<{ section: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { section } = await params
  if (!isManagementSection(section)) notFound()
  return <LeagueWorkspace section={section} initialTeamFilters={readTeamFilters(await searchParams)} />
}
