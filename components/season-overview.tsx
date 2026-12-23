'use client'

import Link from 'next/link'
import { useState, type ComponentProps, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRightIcon, ChevronRightIcon, TrophyIcon } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from 'cn'
import { leagueRequest } from '@/lib/league-client'
import { saveGamesView } from '@/lib/games-view'
import { formatGameDateTime, formatGameTime, zonedDate } from '@/lib/league-time'
import { buildAttentionItems, buildSetupSteps, divisionWinner, gamesProgress, groupGamesByDay, hasStandings, playoffProgress, scoresListed, stageLabel, type AttentionItem, type OverviewDivision, type OverviewGame, type SeasonOverviewData } from '@/lib/season-overview'
import { GameScoreDialog } from '@/components/game-score-dialog'
import { SeasonStatusBadge } from '@/components/season-status-badge'
import { SetupStepMark } from '@/components/setup-progress-card'
import { useWorkspace } from '@/components/workspace-context'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

type OverviewSeason = { id: string; name: string; status: 'draft' | 'active' | 'completed'; start_date: string | null; end_date: string | null }
type OverviewLeague = { id: string; name: string; time_zone?: string | null }
type DescribeGame = (game: OverviewGame) => string

const rangeFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const calendarDay = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00Z`)
const joined = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' · ')

function seasonDates(season: OverviewSeason) {
  if (season.start_date && season.end_date) return rangeFormat.formatRange(calendarDay(season.start_date), calendarDay(season.end_date))
  if (season.start_date) return `Starts ${rangeFormat.format(calendarDay(season.start_date))}`
  return 'Dates not set'
}

// The heading and the page read the same cached summary, so opening the Overview makes one request.
function useSeasonSummary(seasonId: string, followLiveGames = false) {
  const client = useQueryClient()
  const path = `seasons/${seasonId}/dashboard`
  return useQuery({ queryKey: ['league', path], queryFn: () => leagueRequest<SeasonOverviewData>(path, client), retry: false,
    // While a game is live, the overview refreshes so its score keeps up.
    refetchInterval: (query) => followLiveGames && query.state.data?.live?.length ? 10_000 : false })
}

// The Overview is about one season, so its name, status and progress are the page heading.
export function SeasonHeading({ season }: { season: OverviewSeason }) {
  const { data } = useSeasonSummary(season.id)
  const progress = data && gamesProgress(data.totals)
  return <div className="flex min-w-0 flex-col gap-2">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <h2 className="min-w-0 text-2xl font-semibold tracking-tight break-words">{season.name}</h2>
      <SeasonStatusBadge status={season.status} />
    </div>
    {/* Phones stack the dates and the count, so neither breaks mid-phrase. */}
    <p className="flex flex-col text-sm text-muted-foreground sm:flex-row sm:gap-1.5">
      <span>{seasonDates(season)}</span>
      {progress && <><span aria-hidden="true" className="hidden sm:inline">·</span><span>{progress}</span></>}
    </p>
  </div>
}

export function SeasonHeadingSkeleton() {
  return <div aria-hidden="true" className="flex w-full max-w-md flex-col gap-2">
    <Skeleton className="h-8 w-44 motion-reduce:animate-none" />
    <Skeleton className="h-5 w-full motion-reduce:animate-none" />
  </div>
}

export function OverviewSkeleton() {
  return <div aria-busy="true">
    <span role="status" className="sr-only">Loading the season overview…</span>
    <Columns main={<Skeleton aria-hidden="true" className="h-80 rounded-xl motion-reduce:animate-none" />} side={<Skeleton aria-hidden="true" className="h-64 rounded-xl motion-reduce:animate-none" />} />
  </div>
}

// What an organizer needs on opening a season: what to fix, the next games, the latest results and the standings.
// A part with nothing to show is left out.
export function SeasonOverview({ season, league, hideSetup = false }: { season: OverviewSeason; league: OverviewLeague; hideSetup?: boolean }) {
  const overview = useSeasonSummary(season.id, true)
  const { data } = overview
  const failure = overview.isError && <Alert variant="destructive"><AlertTitle>Couldn’t {data ? 'refresh' : 'load'} the overview</AlertTitle><AlertDescription><p>{overview.error.message}</p><Button variant="outline" size="sm" className="mt-3" onClick={() => void overview.refetch()}>Try again</Button></AlertDescription></Alert>
  if (!data) return failure || <OverviewSkeleton />

  const timeZone = league.time_zone
  const today = zonedDate(new Date().toISOString(), timeZone)
  const live = data.live ?? []
  // With one division or one venue, naming it on every game would only repeat the same words.
  const round: DescribeGame = (game) => joined(data.divisions.length > 1 && game.division_name, stageLabel(game.stage))
  const roundAndVenue: DescribeGame = (game) => joined(round(game), data.totals.venues > 1 && game.venue_name)
  const games = live.length + data.upcoming.length > 0 && <GamesCard live={live} upcoming={data.upcoming} describe={roundAndVenue} timeZone={timeZone} today={today} />

  if (season.status === 'draft') return <div className="flex flex-col gap-6">
    {failure}
    {hideSetup ? games : <Columns main={<SeasonChecklist data={data} season={season} today={today} />} side={games} />}
  </div>

  const attention = season.status === 'active' ? buildAttentionItems(data, league.name) : []
  const results = data.recent.length > 0
  // A missing score or schedule already explains why no games are listed.
  const explained = attention.some((item) => item.key === 'scores' || item.key === 'schedule')
  return <div className="flex flex-col gap-6">
    {failure}
    <Columns main={<>
      {attention.length > 0 && <NeedsAttention items={attention} games={data.awaitingResults.games} describe={round} timeZone={timeZone} />}
      {season.status === 'completed' && <WinnersCard divisions={data.divisions} />}
      {games}
      {results && <ResultsCard games={data.recent} describe={round} timeZone={timeZone} linkToGames={!games} />}
      {!games && !results && !explained && <NoGames scheduled={data.totals.games > 0} />}
    </>} side={data.divisions.some(hasStandings) && <StandingsCard divisions={data.divisions} showProgress={season.status === 'active'} />} />
  </div>
}

// One column, or a narrower second one once the page area has room for both. An open sidebar counts, which the viewport would miss.
function Columns({ main, side }: { main: ReactNode; side?: ReactNode }) {
  return <div className="@container"><div className={cn('grid items-start gap-6', side && '@4xl:grid-cols-[minmax(0,1fr)_22rem]')}>
    <div className="flex min-w-0 flex-col gap-6">{main}</div>
    {side && <div className="flex min-w-0 flex-col gap-6">{side}</div>}
  </div></div>
}

function SectionCard({ title, action, description, children }: { title: string; action?: ReactNode; description?: ReactNode; children: ReactNode }) {
  return <Card className="gap-0 py-0">
    <CardHeader className="flex flex-wrap items-center justify-between gap-x-3 border-b py-3 [.border-b]:pb-3">
      <CardTitle><h3 className="flex min-h-8 items-center text-base font-semibold">{title}</h3></CardTitle>
      {action}
      {description && <CardDescription className="basis-full">{description}</CardDescription>}
    </CardHeader>
    {children}
  </Card>
}

// A real link that looks like a button. Rendering Button as a link would announce it as a button.
function ButtonLink({ variant = 'outline', className, ...props }: ComponentProps<typeof Link> & { variant?: 'default' | 'outline' | 'ghost' }) {
  return <Link className={cn(buttonVariants({ variant, size: 'sm' }), className)} {...props} />
}

function SectionLink({ children, ...props }: ComponentProps<typeof Link>) {
  return <ButtonLink variant="ghost" {...props}>{children}<ArrowRightIcon aria-hidden="true" data-icon="inline-end" /></ButtonLink>
}

// A side waiting for the standings or an earlier playoff game has no team yet, so its placeholder name is muted.
function Matchup({ game, className }: { game: OverviewGame; className?: string }) {
  return <p className={cn('min-w-0 break-words', className)}>
    <span className={cn(!game.home_season_team_id && 'text-muted-foreground')}>{game.home_name}</span>
    {' '}<span className="font-normal text-muted-foreground">vs</span>{' '}
    <span className={cn(!game.away_season_team_id && 'text-muted-foreground')}>{game.away_name}</span>
  </p>
}

// Problems in a started season, each with one action. The oldest missing scores can be recorded right here.
function NeedsAttention({ items, games, describe, timeZone }: { items: AttentionItem[]; games: OverviewGame[]; describe: DescribeGame; timeZone?: string | null }) {
  const [scoring, setScoring] = useState<OverviewGame | null>(null)
  const [pending, setPending] = useState(false)
  return <SectionCard title="Needs attention">
    <ul className="@container divide-y">{items.map((item) => item.key === 'scores' ? <li key={item.key} className="px-(--card-spacing) py-4">
      <p className="pb-1 font-medium">{item.title}</p>
      <ul>{games.slice(0, scoresListed).map((game) => <li key={game.id} className="flex items-center justify-between gap-4 py-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <Matchup game={game} />
          <p className="text-xs text-muted-foreground">{joined(describe(game), formatGameDateTime(game.scheduled_at, timeZone, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</p>
        </div>
        <Button variant="outline" size="sm" aria-label={`Record score for ${game.home_name} vs ${game.away_name}`} onClick={() => setScoring(game)}>Record score</Button>
      </li>)}</ul>
      {item.action && <SectionLink href={item.href} className="mt-1 -mb-1 -ml-2.5">{item.action}</SectionLink>}
    </li> : <li key={item.key} className="flex flex-col items-start gap-3 px-(--card-spacing) py-4 @lg:flex-row @lg:items-center @lg:justify-between">
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="font-medium">{item.title}</p>
        {item.detail && <p className="break-words text-muted-foreground">{item.detail}</p>}
      </div>
      <ButtonLink href={item.href}>{item.action}</ButtonLink>
    </li>)}</ul>
    <Dialog open={!!scoring} onOpenChange={(open) => { if (!open && !pending) setScoring(null) }}>
      <DialogContent showCloseButton={!pending} className="sm:max-w-lg">
        {scoring && <GameScoreDialog key={scoring.id} game={scoring} stage={stageLabel(scoring.stage)} timeZone={timeZone} onClose={() => setScoring(null)} onSaved={() => { setScoring(null); toast.success('Final score saved.') }} onPendingChange={setPending} />}
      </DialogContent>
    </Dialog>
  </SectionCard>
}

const gameRow = 'grid grid-cols-[4.5rem_minmax(0,1fr)] items-baseline gap-x-3 gap-y-0.5 px-(--card-spacing) py-2 @2xl:grid-cols-[5rem_minmax(0,1fr)_minmax(0,1fr)_1rem]'
const gameDetails = 'col-start-2 min-w-0 text-xs break-words text-muted-foreground empty:hidden @2xl:col-start-3 @2xl:text-sm'
const groupLabel = 'flex items-center gap-2 px-(--card-spacing) pb-1 text-xs font-medium text-muted-foreground'

// Live games first, then the next ones under their day. A game takes one line once the card is wide enough.
function GamesCard({ live, upcoming, describe, timeZone, today }: { live: OverviewGame[]; upcoming: OverviewGame[]; describe: DescribeGame; timeZone?: string | null; today: string }) {
  return <SectionCard title="Games" action={<SectionLink href="/manage/games" className="-mr-1.5">All games</SectionLink>}>
    <div className="@container divide-y">
      {live.length > 0 && <div className="py-3">
        <h4 className={groupLabel}><span aria-hidden="true" className="size-2 rounded-full bg-live motion-safe:animate-pulse" />Live now</h4>
        <ul>{live.map((game) => <li key={game.id}>
          <Link href={`/scorekeeping/games/${game.id}`} className={cn(gameRow, 'grid-cols-[4.5rem_minmax(0,1fr)_1rem] outline-none transition-colors hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset')}>
            <span className="font-semibold tabular-nums text-live-ink">{game.live_home_score ?? 0}–{game.live_away_score ?? 0}</span>
            <Matchup game={game} className="font-medium" />
            <p className={gameDetails}>{describe(game)}</p>
            <ChevronRightIcon aria-hidden="true" className="col-start-3 row-span-2 row-start-1 size-4 self-center text-muted-foreground @2xl:col-start-4 @2xl:row-span-1" />
          </Link>
        </li>)}</ul>
      </div>}
      {groupGamesByDay(upcoming, timeZone, today).map((group) => <div key={group.key} className="py-3">
        <h4 className={groupLabel}>{group.label}</h4>
        <ul>{group.games.map((game) => <li key={game.id} className={gameRow}>
          <span className="tabular-nums text-muted-foreground">{game.scheduled_at ? formatGameTime(game.scheduled_at, timeZone) : '—'}</span>
          <Matchup game={game} className="font-medium" />
          <p className={gameDetails}>{describe(game)}</p>
        </li>)}</ul>
      </div>)}
    </div>
  </SectionCard>
}

// The same columns as the Games card, with each team on its own line so the scores line up.
function ResultsCard({ games, describe, timeZone, linkToGames }: { games: OverviewGame[]; describe: DescribeGame; timeZone?: string | null; linkToGames: boolean }) {
  return <SectionCard title="Recent results" action={linkToGames && <SectionLink href="/manage/games" className="-mr-1.5">All games</SectionLink>}>
    <div className="@container"><ul className="divide-y">{games.slice(0, 4).map((game) => {
      const homeWon = (game.home_score ?? 0) > (game.away_score ?? 0)
      const sides = [{ name: game.home_name, score: game.home_score, won: homeWon }, { name: game.away_name, score: game.away_score, won: !homeWon }]
      return <li key={game.id} className={cn(gameRow, 'py-3')}>
        <span className="tabular-nums text-muted-foreground">{formatGameDateTime(game.scheduled_at, timeZone, { month: 'short', day: 'numeric' })}</span>
        <div className="flex min-w-0 flex-col gap-0.5 @2xl:pr-10">{sides.map((side, index) => <p key={index} className={cn('flex justify-between gap-4', side.won ? 'font-semibold' : 'text-muted-foreground')}>
          <span className="min-w-0 break-words">{side.name}</span><span className="tabular-nums">{side.score}</span>
        </p>)}</div>
        <p className={gameDetails}>{joined(describe(game), game.forfeited_by_season_team_id && 'Forfeit')}</p>
      </li>
    })}</ul></div>
  </SectionCard>
}

const signed = (value: number) => value > 0 ? `+${value}` : String(value)

// Standings for one division at a time. The picker follows the workspace division, so Full standings opens the same one.
function StandingsCard({ divisions, showProgress }: { divisions: OverviewDivision[]; showProgress: boolean }) {
  const { division: workspaceDivision, changeDivision } = useWorkspace()
  const selected = divisions.find((division) => division.id === workspaceDivision?.id) ?? divisions[0]
  // With one division, the page heading already says how many games are played.
  const progress = playoffProgress(selected) ?? (divisions.length > 1 ? gamesProgress(selected) : null)
  return <SectionCard title="Standings" description={showProgress && progress} action={divisions.length > 1 && <Select value={selected.id} onValueChange={(value) => { if (value) changeDivision(value) }} items={divisions.map((division) => ({ value: division.id, label: division.name }))}>
    <SelectTrigger size="sm" aria-label="Standings division" className="w-36"><SelectValue /></SelectTrigger>
    <SelectContent alignItemWithTrigger={false}><SelectGroup>{divisions.map((division) => <SelectItem key={division.id} value={division.id}>{division.name}</SelectItem>)}</SelectGroup></SelectContent>
  </Select>}>
    {hasStandings(selected) ? <Table className="table-fixed">
      <caption className="sr-only">{selected.name} standings</caption>
      <TableHeader className="bg-muted/30"><TableRow>
        <TableHead scope="col" className="w-11 pl-(--card-spacing)">#</TableHead>
        <TableHead scope="col">Team</TableHead>
        <TableHead scope="col" className="w-14 text-right"><abbr title="Wins and losses" className="no-underline">W–L</abbr></TableHead>
        <TableHead scope="col" className="w-18 pr-(--card-spacing) text-right"><abbr title="Point difference" className="no-underline">Diff</abbr></TableHead>
      </TableRow></TableHeader>
      <TableBody>{selected.standings.slice(0, 8).map((row, index) => <TableRow key={row.id}>
        <TableCell className="pl-(--card-spacing) tabular-nums text-muted-foreground">{index + 1}</TableCell>
        <TableCell className="truncate font-medium" title={row.name}>{row.name}</TableCell>
        <TableCell className="text-right tabular-nums">{row.wins}–{row.losses}</TableCell>
        <TableCell className="pr-(--card-spacing) text-right tabular-nums text-muted-foreground">{signed(row.pointDifference)}</TableCell>
      </TableRow>)}</TableBody>
    </Table> : <p className="px-(--card-spacing) py-6 text-muted-foreground">No results in {selected.name} yet.</p>}
    <div className="flex flex-wrap items-center justify-between border-t px-(--card-spacing) py-2">
      <SectionLink href="/manage/standings" className="-ml-2.5" onClick={() => changeDivision(selected.id)}>Full standings</SectionLink>
      {selected.playoffs && <SectionLink href="/manage/games" className="-mr-1.5" onClick={() => saveGamesView('bracket')}>Bracket</SectionLink>}
    </div>
  </SectionCard>
}

function WinnersCard({ divisions }: { divisions: OverviewDivision[] }) {
  const winners = divisions.map((division) => ({ division, winner: divisionWinner(division) })).filter((item) => item.winner)
  if (!winners.length) return null
  return <SectionCard title={winners.length > 1 ? 'Winners' : 'Winner'}>
    <div className="@container"><ul className="grid gap-x-8 gap-y-5 px-(--card-spacing) py-5 @lg:grid-cols-2">{winners.map(({ division, winner }) => <li key={division.id} className="flex min-w-0 items-start gap-2.5">
      <TrophyIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning-ink" />
      <div className="min-w-0"><p className="font-semibold break-words">{winner!.name}</p><p className="text-muted-foreground">{joined(divisions.length > 1 && division.name, winner!.label)}</p></div>
    </li>)}</ul></div>
  </SectionCard>
}

// The steps that take a draft season to its start. Only the first open step gets the primary button.
function SeasonChecklist({ data, season, today }: { data: SeasonOverviewData; season: OverviewSeason; today: string }) {
  const steps = buildSetupSteps(data, season.start_date?.slice(0, 10) ?? null, today)
  const next = steps.find((step) => !step.done)
  return <SectionCard title="Season setup" description={`${steps.filter((step) => step.done).length} of ${steps.length} steps done`}>
    <ol className="@container divide-y">{steps.map((step, index) => <li key={step.key} className="flex flex-col items-start gap-3 px-(--card-spacing) py-4 @lg:flex-row @lg:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <SetupStepMark status={step.done ? 'done' : step === next ? 'current' : 'upcoming'} number={index + 1} />
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className={cn('font-medium', step.done && 'text-muted-foreground')}>{step.title}<span className="sr-only">{step.done ? ' (done)' : ' (to do)'}</span></p>
          <p className="text-muted-foreground">{step.detail}</p>
        </div>
      </div>
      {!step.done && <ButtonLink href={step.href} variant={step === next ? 'default' : 'outline'} className="ml-10 @lg:ml-0">{step.action}</ButtonLink>}
    </li>)}</ol>
  </SectionCard>
}

function NoGames({ scheduled }: { scheduled: boolean }) {
  return <Card><CardContent className="items-start gap-4">
    <div className="flex flex-col gap-1">
      <h3 className="text-base font-semibold">{scheduled ? 'No upcoming games' : 'No games yet'}</h3>
      <p className="text-muted-foreground">{scheduled ? 'Nothing else is scheduled for this season right now.' : 'Register at least two teams in a division, then generate the schedule.'}</p>
    </div>
    <ButtonLink href={scheduled ? '/manage/games' : '/manage/teams'} variant={scheduled ? 'outline' : 'default'}>{scheduled ? 'Open games' : 'Manage teams'}</ButtonLink>
  </CardContent></Card>
}
