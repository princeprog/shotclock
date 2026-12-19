'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChartNoAxesColumnIcon, SearchIcon } from 'lucide-react'
import { DataPagination } from '@/components/data-pagination'
import { LoadError } from '@/components/organization-management'
import { ReportExport } from '@/components/report-export'
import { SortableHead } from '@/components/sortable-head'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table'
import { useWorkspace } from '@/components/workspace-context'
import { leagueRequest } from '@/lib/league-client'
import type { PlayerStatRow, SeasonReport } from '@/lib/phase6'
import { checkedReport, orderedPlayers, reportPath, statColumns, type PlayerOrder, type StatKey } from '@/lib/season-reports'
import { nextSort } from '@/lib/table-sort'

export function PlayerStatistics() {
  const { organizations, organization, leagues, league, seasons, season, divisions, division } = useWorkspace()
  const sources = [organizations, leagues, seasons, divisions]
  const problem = sources.find(query => query.isError)
  let content: ReactNode
  if (problem?.error) {
    content = <LoadError subject="the workspace" error={problem.error} retry={() => void problem.refetch()} />
  } else if (sources.some(query => query.isLoading)) {
    content = <Skeleton role="status" aria-label="Loading seasons" className="h-48" />
  } else if (!organization || organization.suspended_at || !['owner', 'admin'].includes(organization.role)) {
    content = <Alert>
      <AlertTitle>Choose an organization you manage</AlertTitle>
      <AlertDescription><Link href="/organizations" className="underline">Choose organization</Link></AlertDescription>
    </Alert>
  } else if (!league || !season) {
    content = <Alert>
      <AlertTitle>Choose a league and season to view player statistics</AlertTitle>
      <AlertDescription><Link className="underline" href={league ? '/manage/seasons' : '/manage/leagues'}>{league ? 'Manage seasons' : 'Manage leagues'}</Link></AlertDescription>
    </Alert>
  } else {
    content = <SeasonPlayers key={season.id} seasonId={season.id} initialDivision={division?.id ?? ''} />
  }
  return <main className="mx-auto flex w-full min-w-0 max-w-7xl flex-1 flex-col gap-6 p-4 md:p-8">
    <div className="flex flex-col gap-2 border-b pb-6">
      <h2 className="text-2xl font-semibold tracking-tight">Player statistics</h2>
      <p className="text-sm text-muted-foreground">Compare totals and per-game averages from finalized games with recorded player stats.</p>
    </div>
    {content}
  </main>
}

function SeasonPlayers({ seasonId, initialDivision }: { seasonId: string; initialDivision: string }) {
  const { divisions } = useWorkspace()
  const client = useQueryClient()
  const [divisionId, setDivision] = useState(initialDivision)
  const [teamId, setTeam] = useState('')
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const [order, setOrder] = useState<PlayerOrder>({ measure: 'totals', sort: { key: 'points', dir: 'desc' } })
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const region = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(draft.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [draft])
  const typing = search !== draft.trim()
  const teamPath = `seasons/${seasonId}/teams?divisionId=${encodeURIComponent(divisionId)}`
  const teams = useQuery({
    queryKey: ['league', teamPath],
    queryFn: ({ signal }) => leagueRequest<{ id: string; name: string }[]>(teamPath, client, 'GET', undefined, { signal }),
    enabled: !!divisionId, retry: false,
  })
  const filters = { kind: 'player-stats' as const, seasonId, divisionId, teamId, search }
  const path = reportPath(filters, 'internal')
  const stats = useQuery({
    queryKey: ['league', path],
    queryFn: async ({ signal }) => checkedReport(
      await leagueRequest<SeasonReport<PlayerStatRow>>(path, client, 'GET', undefined, { signal }), 'internal',
    ),
    enabled: !typing, gcTime: 0, retry: false, networkMode: 'always',
  })
  const sorted = useMemo(() => orderedPlayers(stats.data?.rows ?? [], order), [stats.data, order])
  const total = sorted.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const current = Math.min(page, totalPages)
  const start = (current - 1) * pageSize
  const perGame = order.measure === 'perGame'
  const filtered = !!(divisionId || teamId || draft)
  const loading = typing || stats.isPending

  function chooseDivision(id: string) {
    setDivision(id)
    setTeam('')
    setPage(1)
  }
  function clear() {
    chooseDivision('')
    setDraft('')
    setSearch('')
  }
  function goToPage(next: number) {
    setPage(next)
    region.current?.focus()
    region.current?.scrollTo({ top: 0 })
  }
  function sortBy(key: StatKey) {
    setOrder({ ...order, sort: nextSort(order.sort, key) })
    setPage(1)
    region.current?.scrollTo({ top: 0 })
  }

  return <section aria-label="Season statistics" className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
    <div className="grid min-w-0 grid-cols-2 items-end gap-3 lg:grid-cols-[1fr_1fr_1.25fr]">
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">Division
        <NativeSelect className="w-full font-normal" value={divisionId} onChange={e => chooseDivision(e.target.value)}>
          <option value="">All divisions</option>
          {divisions.data?.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </NativeSelect>
      </label>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">Team
        <NativeSelect className="w-full font-normal" disabled={!divisionId || !teams.isSuccess} value={teamId}
          onChange={e => { setTeam(e.target.value); setPage(1) }}>
          <option value="">{!divisionId ? 'Select a division first' : teams.isLoading ? 'Loading teams…' : 'All teams'}</option>
          {teams.data?.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </NativeSelect>
      </label>
      <label className="col-span-2 grid min-w-0 gap-1.5 text-sm font-medium lg:col-span-1">Player
        <span className="relative">
          <SearchIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" maxLength={200} placeholder="Search by name" className="pl-9 font-normal" value={draft}
            onChange={e => { setDraft(e.target.value); setPage(1) }} />
        </span>
      </label>
    </div>
    {teams.isError && <LoadError subject="teams" error={teams.error} retry={() => void teams.refetch()} />}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div role="group" aria-label="Statistics view" className="inline-flex gap-1 rounded-lg border bg-muted/30 p-1">
        {(['totals', 'perGame'] as const).map(measure => <Button key={measure} size="sm" type="button"
          variant={order.measure === measure ? 'outline' : 'ghost'} aria-pressed={order.measure === measure}
          onClick={() => { setOrder({ ...order, measure }); setPage(1) }}>
          {measure === 'totals' ? 'Totals' : 'Per game'}
        </Button>)}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {filtered && <Button type="button" variant="ghost" size="sm" onClick={clear}>Clear filters</Button>}
        {!loading && stats.isSuccess && <ReportExport {...filters} playerOrder={order} teamName={teams.data?.find(t => t.id === teamId)?.name} />}
      </div>
    </div>
    {loading ? <Skeleton role="status" aria-label="Loading player statistics" className="h-72" />
      : stats.isError ? <LoadError subject="player statistics" error={stats.error} retry={() => void stats.refetch()} />
        : total === 0 ? <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon"><ChartNoAxesColumnIcon aria-hidden="true" /></EmptyMedia>
            <EmptyTitle>{filtered ? 'No matching players' : 'No player statistics yet'}</EmptyTitle>
            <EmptyDescription>{filtered ? 'Try another name or expand your filters.' : 'Players appear here after a live-scored game is finalized.'}</EmptyDescription>
          </EmptyHeader>
        </Empty>
          : <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
            <p className="border-b px-3 py-2 text-xs text-muted-foreground md:hidden">Scroll across to see all stats.</p>
            <div ref={region} role="region" aria-labelledby="player-stats-caption" tabIndex={0}
              className="relative max-h-[65dvh] overflow-auto scroll-pt-12 scroll-pl-32 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring md:scroll-pl-40">
              <table className="w-full min-w-[44rem] text-sm tabular-nums md:min-w-[54rem]">
                <caption id="player-stats-caption" className="sr-only">Player {perGame ? 'averages per game' : 'totals'}, {total} players</caption>
                <TableHeader className="sticky top-0 z-20 bg-muted">
                  <TableRow>
                    <StatsHeading column="name" label="Player" order={order} sortBy={sortBy} />
                    <StatsHeading column="team" label="Team" order={order} sortBy={sortBy} />
                    {!divisionId && <StatsHeading column="division" label="Division" order={order} sortBy={sortBy} />}
                    <StatsHeading column="games" label="GP" full="Games played" order={order} sortBy={sortBy} />
                    {statColumns.map(([key, short, full]) => <StatsHeading key={key} column={key} label={short} full={full} order={order} sortBy={sortBy} />)}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sorted.slice(start, start + pageSize).map((row, index) => <TableRow key={index} className="group">
                    <th scope="row" className="sticky left-0 z-10 w-32 max-w-32 border-r bg-card px-3 py-3 text-left font-medium wrap-anywhere group-hover:bg-muted md:w-40 md:max-w-40">
                      {row.name}{row.jersey !== null && <span className="ml-1 text-xs text-muted-foreground">#{row.jersey}</span>}
                      <span className="mt-0.5 block text-xs font-normal text-muted-foreground md:hidden">{row.team}{!divisionId && ' · ' + row.division}</span>
                    </th>
                    <TableCell className="hidden max-w-40 whitespace-normal wrap-anywhere md:table-cell">{row.team}</TableCell>
                    {!divisionId && <TableCell className="hidden max-w-32 whitespace-normal wrap-anywhere md:table-cell">{row.division}</TableCell>}
                    <TableCell className="text-right">{row.games}</TableCell>
                    {statColumns.map(([key]) => <TableCell key={key} className={`text-right last:pr-4 ${order.sort?.key === key ? 'font-semibold' : ''}`}>
                      {perGame ? row.perGame[key].toFixed(1) : row.totals[key]}
                    </TableCell>)}
                  </TableRow>)}
                </TableBody>
              </table>
            </div>
            <div className="[&_nav]:flex-wrap max-sm:[&_nav>span:first-child]:sr-only">
              <DataPagination meta={{ page: current, pageSize, total, totalPages }} onPageChange={goToPage}
                onPageSizeChange={size => { setPageSize(size); goToPage(1) }} />
            </div>
          </div>}
    <p role="status" className="sr-only">{order.sort ? `Sorted by ${order.sort.key}, ${order.sort.dir === 'asc' ? 'ascending' : 'descending'}` : 'Default order'} · {total} players</p>
  </section>
}

function StatsHeading({ column, label, full, order, sortBy }: {
  column: StatKey; label: string; full?: string; order: PlayerOrder; sortBy: (key: StatKey) => void
}) {
  const direction = order.sort?.key === column ? order.sort.dir : null
  const numeric = !!full
  return <SortableHead column={column} sort={order.sort} onSort={sortBy} end={numeric}
    aria-sort={direction ? direction === 'asc' ? 'ascending' : 'descending' : undefined}
    className={column === 'name' ? 'sticky left-0 z-10 border-r bg-muted pl-3' : numeric ? 'text-right last:pr-4' : 'hidden md:table-cell'}>
    {full ? <><abbr title={full} className="no-underline">{label}</abbr><span className="sr-only"> ({full})</span></> : label}
  </SortableHead>
}
