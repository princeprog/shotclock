import { ScheduleGeneratorPage } from '@/components/schedule-generator-page'

// Setup sends owners here and expects them back. Any other return address is ignored.
export default async function GenerateSchedulePage({ searchParams }: { searchParams: Promise<{ returnTo?: string | string[] }> }) {
  const { returnTo } = await searchParams
  return <ScheduleGeneratorPage returnTo={returnTo === '/setup' ? '/setup' : undefined} />
}
