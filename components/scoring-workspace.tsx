'use client'

import { useId, useState, useSyncExternalStore, type ReactNode } from 'react'
import { CheckIcon, HistoryIcon, TimerIcon, Undo2Icon, UserRoundIcon } from 'lucide-react'
import { cn } from 'cn'
import { PlayerStatControls } from '@/components/player-stat-controls'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { describePlay, FOUL_LIMIT, formatClock, fouledOut, periodLabel, type LivePlay, type LivePlayer, type LiveState, type LiveTeam, type PlayKind, type Participation } from '@/lib/live-scoring'
import styles from './scorekeeper-console.module.css'

export type PlayerSelection = { teamId: string; rosterId: string } | null
export type Side = 'home' | 'away'
type RecordPlay = (kind: PlayKind, points?: number) => void

// Shotclock orange marks the home side, slate the away side, in the scoreboard, the line score and the rosters.
// The fallbacks keep the jersey badge readable if the console stylesheet has not loaded yet.
export const sideColor: Record<Side, string> = { home: 'bg-(--home,#e67145)', away: 'bg-(--away,#64748b)' }
const scores = [1, 2, 3] as const
const statistics = [
  ['rebound', 'Rebound'], ['assist', 'Assist'], ['steal', 'Steal'],
  ['block', 'Block'], ['turnover', 'Turnover'], ['foul', 'Foul'],
] as const
const panelClass = 'min-w-0 gap-0 rounded-xl border py-0 shadow-xs ring-0 [--card-spacing:1rem] lg:[--card-spacing:1.25rem]'

export function deskClock(ms: number) {
  const time = formatClock(ms)
  return time.includes(':') ? time.padStart(5, '0') : time
}

function TeamScore({ team, side, threshold }: { team: LiveTeam; side: Side; threshold: number }) {
  const away = side === 'away'
  return <div className={cn('flex min-w-0 flex-col gap-2 lg:flex-row lg:items-center lg:justify-between lg:gap-4', away ? 'items-end text-right lg:flex-row-reverse' : 'items-start')}>
    <div className="min-w-0">
      <div className={cn('flex items-start gap-2.5', away && 'flex-row-reverse')}>
        <span title={`Team fouls · opponent bonus at ${threshold}`} className={cn('inline-flex min-w-10 shrink-0 flex-col items-center rounded-md border px-2 py-1', team.teamFouls >= threshold ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400' : 'border-border/70 bg-muted/40 text-muted-foreground')}>
          <span className="sr-only">{team.name}: {team.teamFouls} team fouls{team.teamFouls >= threshold ? ', opponent in bonus' : ''}</span>
          <span aria-hidden="true" className="text-[9px] leading-3 font-semibold tracking-wider">TF</span>
          <strong aria-hidden="true" className={cn('text-base leading-5 font-semibold tabular-nums', team.teamFouls < threshold && 'text-foreground')}>{team.teamFouls}</strong>
        </span>
        <h2 className={cn('flex min-w-0 items-center gap-2 pt-1 text-xl leading-tight font-semibold tracking-tight lg:text-2xl', away && 'flex-row-reverse')}>
          <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', sideColor[side])} /><span className="min-w-0 break-words [overflow-wrap:anywhere]">{team.name}</span>
        </h2>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{away ? 'Away' : 'Home'}{team.inBonus && <span className="ml-2 font-medium text-emerald-700 dark:text-emerald-400">In bonus</span>}</p>
    </div>
    <strong aria-live="polite" className="shrink-0 text-5xl leading-none font-bold tracking-tight tabular-nums lg:text-6xl">{team.score}</strong>
  </div>
}

// Compact period totals leave the working area available for statistics.
function LineScore({ view }: { view: LiveState }) {
  const lines = view.periodScores
  return <div role="region" aria-label="Score by period" tabIndex={0} className="max-w-full overflow-x-auto rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">
    <table className="w-full text-center text-xs tabular-nums">
      <caption className="sr-only">Score by period</caption>
      <thead><tr><th scope="col" className="p-2 text-left font-medium text-muted-foreground">Team</th>{lines.map((line) => <th key={line.period} scope="col" className={cn('min-w-9 p-2 font-medium', line.period === view.period ? 'bg-muted text-foreground' : 'text-muted-foreground')}>{periodLabel(line.period, view.format.periodCount)}</th>)}</tr></thead>
      <tbody>{(['home', 'away'] as const).map((side) => <tr key={side}><th scope="row" className="max-w-24 truncate p-2 text-left font-medium" title={view[side].name}>{view[side].name}</th>{lines.map((line) => <td key={line.period} className={cn('p-2', line.period === view.period && 'bg-muted font-semibold')}>{line.period <= view.period ? line[side] : '–'}</td>)}</tr>)}</tbody>
    </table>
  </div>
}

export function GameFlowBoard({ view, children }: { view: LiveState; children?: ReactNode }) {
  return <Card className="gap-0 rounded-xl border py-0 shadow-xs ring-0">
    <div className="grid grid-cols-2 items-center gap-x-6 gap-y-4 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,20rem)_minmax(0,1fr)] sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(14rem,26rem)_minmax(0,1fr)] lg:gap-x-10 lg:px-8">
      <TeamScore team={view.home} side="home" threshold={view.format.bonusFouls} />
      <div className="col-span-2 sm:col-span-1 sm:col-start-2 sm:row-start-1"><LineScore view={view} /></div>
      <div className="col-start-2 row-start-1 sm:col-start-3"><TeamScore team={view.away} side="away" threshold={view.format.bonusFouls} /></div>
    </div>
    {children}
  </Card>
}

// Until a player is selected the score buttons stay outlined, so the resting pad does not shout.
function PlayButtons({ disabled, idle = false, onPlay }: { disabled: boolean; idle?: boolean; onPlay: RecordPlay }) {
  return <div className={styles.statPad}>
    <p className="mb-2 text-xs font-medium text-muted-foreground">Add points</p>
    <div className="grid grid-cols-3 gap-2">
      {scores.map((points) => <Button key={points} variant={idle ? 'outline' : 'default'} disabled={disabled} onClick={() => onPlay('points', points)} className="h-auto min-h-20 flex-col gap-1 py-3"><span className="text-3xl leading-none font-semibold tabular-nums">+{points}</span><span className="text-[11px] font-normal opacity-75">{points === 1 ? 'Free throw' : `${points}-point shot`}</span></Button>)}
    </div>
    <p className="mb-2 mt-5 text-xs font-medium text-muted-foreground">Record statistic</p>
    <div className="grid grid-cols-2 gap-2">
      {statistics.map(([kind, name]) => <Button key={kind} variant="outline" disabled={disabled} onClick={() => onPlay(kind)} className="h-12 justify-between px-3 font-medium"><span>{name}</span><span aria-hidden="true" className="text-muted-foreground">+</span></Button>)}
    </div>
  </div>
}

// Shown in place of a working pad once the selected player has fouled out.
function FouledOutNote() {
  return <p role="status" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
    <span className="font-semibold">Fouled out.</span> {FOUL_LIMIT} personal fouls, so no more plays can be recorded for this player. Undo a foul if it was a mistake.
  </p>
}

// The most recent play, with Undo. A fresh play arrives with a brief orange wash, the confirmation the scorekeeper looks for.
function PlayReceipt({ view, canUndo, freshPlayId, onUndo }: { view: LiveState; canUndo: boolean; freshPlayId: string | null; onUndo: (play: LivePlay) => void }) {
  const play = view.plays[0]
  const team = play?.seasonTeamId === view.home.seasonTeamId ? view.home : view.away
  let description = 'No plays recorded yet.'
  if (play?.kind === 'timeout') description = `${team.name} timeout`
  else if (play?.kind === 'period_end') description = `End of ${periodLabel(play.period, view.format.periodCount)}`
  else if (play?.kind === 'points') description = `${play.player ?? team.name} +${play.points}`
  else if (play) description = `${play.player ?? team.name} · ${describePlay({ ...play, player: null })}`
  return <div aria-live="polite">
    <div key={play?.id ?? 'none'} className={cn('flex min-h-14 items-center gap-3 rounded-lg border bg-muted/40 py-1.5 pr-1.5 pl-3', play && !play.voided && play.id === freshPlayId && styles.confirm)}>
      <HistoryIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <p className={cn('min-w-0 flex-1 text-sm', play?.voided && 'text-muted-foreground line-through')}>
        {play && <span className="text-muted-foreground tabular-nums">{periodLabel(play.period, view.format.periodCount)}{play.clockMs !== null && ` ${deskClock(play.clockMs)}`} · </span>}
        <span className="font-medium">{description}</span>
        {play?.kind === 'points' && !play.voided && <> · <span className="whitespace-nowrap">{view.home.name} {view.home.score}–{view.away.score} {view.away.name}</span></>}
      </p>
      {play?.voided && <span className="text-sm text-muted-foreground">Undone</span>}
      {canUndo && play && !play.voided && play.kind !== 'period_end' && <Button variant="outline" className="min-h-11" onClick={() => onUndo(play)}><Undo2Icon data-icon="inline-start" />Undo</Button>}
    </div>
  </div>
}

function RosterPanel({ team, side, selected, disabled, onSelect, onTimeout, timeoutLabel = 'Timeout', timeoutDisabled }: {
  timeoutLabel?: string; timeoutDisabled?: boolean
  team: LiveTeam; side: Side; selected: PlayerSelection; disabled: boolean
  onSelect: (value: PlayerSelection) => void; onTimeout?: (teamId: string) => void
}) {
  const [query, setQuery] = useState('')
  const searchId = useId()
  const needle = query.trim().replace(/^#/, '').toLocaleLowerCase()
  const players = team.players.filter((player) => !needle || player.name.toLocaleLowerCase().includes(needle) || String(player.jersey ?? '') === needle)
  return <Card className={cn(panelClass, styles.roster)} data-side={side}>
    <CardHeader className="border-b py-3 [.border-b]:pb-3">
      <CardTitle><h3 className="flex items-center gap-2 text-lg leading-tight font-semibold"><span aria-hidden="true" className={cn('size-2.5 shrink-0 rounded-full', sideColor[side])} />{team.name}</h3></CardTitle>
      <CardDescription>{team.players.length} players · {team.timeouts} {team.timeouts === 1 ? 'timeout' : 'timeouts'} used</CardDescription>
      {onTimeout && team.seasonTeamId && <CardAction className="self-center">
        <Button type="button" variant="outline" className="min-h-11" disabled={disabled || timeoutDisabled} aria-label={`${timeoutLabel} for ${team.name}`} onClick={() => onTimeout(team.seasonTeamId!)}><TimerIcon data-icon="inline-start" />{timeoutLabel}</Button>
      </CardAction>}
    </CardHeader>
    <search className="border-b px-4 py-3"><Field className="gap-1.5"><FieldLabel htmlFor={searchId} className="sr-only">Search {team.name} roster</FieldLabel>
      <Input id={searchId} name={`roster-${side}`} type="search" placeholder="Find player or jersey…" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
        className="min-h-12" value={query} onChange={(event) => { setQuery(event.target.value); onSelect(null) }} />
    </Field></search>
    <div role="region" aria-label={`${team.name} players`} tabIndex={0} className={styles.rosterScroll}>
    {players.length ? <Table className="table-fixed text-base">
      <TableCaption className="sr-only">{team.name} roster</TableCaption>
      <TableHeader className="[&_th]:h-9 [&_th]:text-xs [&_th]:font-semibold [&_th]:text-muted-foreground">
        <TableRow className="hover:bg-transparent"><TableHead scope="col" className="w-8"><span className="sr-only">Selected</span></TableHead><TableHead scope="col" className="w-12">No.</TableHead><TableHead scope="col">Player</TableHead><TableHead scope="col" className="w-11 text-center">PTS</TableHead><TableHead scope="col" className="w-11 pr-3 text-center">PF</TableHead></TableRow>
      </TableHeader>
      <TableBody>{players.map((player: LivePlayer) => {
        const active = selected !== null && selected.teamId === team.seasonTeamId && selected.rosterId === player.rosterId
        const out = fouledOut(player)
        function select() {
          if (!disabled && team.seasonTeamId) onSelect(active ? null : { teamId: team.seasonTeamId, rosterId: player.rosterId })
        }
        return <TableRow key={player.rosterId} data-state={active ? 'selected' : undefined} className={cn('relative h-16 data-[state=selected]:bg-accent', !disabled && 'cursor-pointer')}>
            <TableCell className="pl-3">{active && <CheckIcon aria-hidden="true" className="size-5 text-orange-700 dark:text-orange-400" />}</TableCell>
            <TableCell className="font-medium tabular-nums"><span className={styles.jersey}>{player.jersey ?? '–'}</span></TableCell>
            <TableCell className="py-0"><Button variant="ghost" disabled={disabled} onClick={select} aria-label={`Select ${player.name}, number ${player.jersey ?? "unassigned"}, ${team.name}`} aria-pressed={active}
              className="h-auto min-h-11 max-w-full justify-start px-0 text-left text-base font-medium whitespace-normal after:absolute after:inset-0 hover:bg-transparent focus-visible:border-transparent focus-visible:ring-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset aria-pressed:font-semibold"><span className="break-words">{player.name}<span className="block text-xs font-normal text-muted-foreground">{player.participation === 'dnp' ? 'DNP' : player.participation === 'played' ? 'Played' : 'Not marked'}</span></span></Button></TableCell>
            <TableCell className="text-center font-semibold tabular-nums">{player.points}</TableCell>
            <TableCell className={cn('pr-4 text-center tabular-nums', out ? 'font-bold text-destructive' : player.fouls === FOUL_LIMIT - 1 && 'font-semibold text-amber-700 dark:text-amber-400')}>
              {player.fouls}{out && <span className="block text-xs">Out</span>}
            </TableCell>
          </TableRow>

      })}</TableBody>
    </Table> : <p className="px-4 py-8 text-center text-muted-foreground">{team.players.length ? 'No players match your search.' : 'No players on this roster.'}</p>}
    </div>
  </Card>
}

function ActionPad({ player, team, side, disabled, readOnly, receipt, onPlay, onClear, onParticipation }: {
  player: LivePlayer | null; team: LiveTeam | null; side: Side; disabled: boolean; readOnly: boolean; receipt: ReactNode; onPlay: RecordPlay; onClear: () => void; onParticipation: (rosterId: string, status: Participation) => void
}) {
  return <Card className={cn(panelClass, 'hidden self-start lg:sticky lg:top-20 lg:flex', styles.actionPad)} data-side={side}>
    <CardHeader className="border-b py-3 [.border-b]:pb-3"><CardTitle><h3 className="text-lg leading-tight font-semibold">Record statistics</h3></CardTitle></CardHeader>
    <CardContent className="gap-4 py-4">
      <div aria-live="polite" className="flex min-h-14 items-center gap-3">
        <span aria-hidden="true" className={cn('grid size-14 shrink-0 place-items-center rounded-lg text-xl font-bold tabular-nums', player ? [sideColor[side], 'text-white'] : 'bg-muted text-muted-foreground')}>
          {player ? player.jersey ?? '–' : <UserRoundIcon className="size-6" />}
        </span>
        {player && team ? <div className="min-w-0 flex-1"><p className="text-xl leading-tight font-semibold break-words">{player.name}</p><p className="mt-1 text-sm text-muted-foreground">{team.name}</p></div>
          : <p className="flex-1 font-medium">{readOnly ? 'Take over scoring to record plays on this device.' : 'Select a player in either roster.'}</p>}
        {player && <Button variant="ghost" className="min-h-11 text-xs" onClick={onClear}>Change</Button>}
      </div>
      {player && <PlayerStatControls player={player} disabled={disabled} onParticipation={onParticipation} />}
      {!readOnly && player && fouledOut(player) && <FouledOutNote />}
      {!readOnly && <PlayButtons disabled={disabled || !player || fouledOut(player) || player.participation === 'dnp'} idle={!player} onPlay={onPlay} />}
      {receipt}
    </CardContent>
  </Card>
}

const mobileQuery = '(max-width: 1023px)'
const subscribeMobile = (callback: () => void) => {
  const media = window.matchMedia(mobileQuery)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}
const mobileSnapshot = () => window.matchMedia(mobileQuery).matches

export function ScoringWorkspace({ view, selected, disabled, readOnly, canUndo, freshPlayId, onSelect, onPlay, onUndo, onTimeout, onParticipation, timeoutLabel, timeoutDisabled }: {
  timeoutLabel?: string; timeoutDisabled?: boolean
  view: LiveState; selected: PlayerSelection; disabled: boolean; readOnly: boolean; canUndo: boolean; freshPlayId: string | null
  onSelect: (value: PlayerSelection) => void; onPlay: RecordPlay; onUndo: (play: LivePlay) => void; onTimeout?: (teamId: string) => void; onParticipation: (rosterId: string, status: Participation) => void
}) {
  const mobile = useSyncExternalStore(subscribeMobile, mobileSnapshot, () => false)
  const [mobileSide, setMobileSide] = useState<Side>('home')
  const team = selected?.teamId === view.home.seasonTeamId ? view.home : selected?.teamId === view.away.seasonTeamId ? view.away : null
  const player = team?.players.find((item) => item.rosterId === selected?.rosterId) ?? null
  const receipt = <PlayReceipt view={view} canUndo={canUndo} freshPlayId={freshPlayId} onUndo={onUndo} />
  const roster = (side: Side) => <RosterPanel team={view[side]} side={side} selected={selected} disabled={disabled} onSelect={onSelect} onTimeout={onTimeout} timeoutLabel={timeoutLabel} timeoutDisabled={timeoutDisabled} />
  if (mobile) return <div className="grid min-w-0 gap-3">
    <Tabs value={mobileSide} onValueChange={(value) => { if (value === 'home' || value === 'away') { setMobileSide(value); onSelect(null) } }}>
      <TabsList aria-label="Team roster" className="grid w-full grid-cols-2 group-data-horizontal/tabs:h-auto">
        {(['home', 'away'] as const).map((side) => <TabsTrigger key={side} value={side} className="min-h-12 min-w-0 whitespace-normal"><span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', sideColor[side])} /><span className="min-w-0 break-words">{view[side].name}</span><span className="ml-1 tabular-nums">{view[side].score}</span></TabsTrigger>)}
      </TabsList>
      {(['home', 'away'] as const).map((side) => <TabsContent key={side} value={side} keepMounted className="data-[hidden]:hidden">{roster(side)}</TabsContent>)}
    </Tabs>
    {receipt}
    <Dialog open={!!player && !readOnly} onOpenChange={(open) => { if (!open) onSelect(null) }}>
      <DialogContent className={cn(styles.mobilePad, 'flex max-h-[92dvh] flex-col gap-3 overflow-y-auto p-4')}>
        {player && team && <>
          <DialogHeader className="shrink-0 pr-8">
            <DialogTitle className="text-lg leading-tight">#{player.jersey ?? '–'} {player.name}</DialogTitle>
            <DialogDescription>{team.name} · {periodLabel(view.period, view.format.periodCount)} · {view.home.score}–{view.away.score}</DialogDescription>
          </DialogHeader>
          <PlayerStatControls player={player} disabled={disabled} onParticipation={onParticipation} />
          {fouledOut(player) && <FouledOutNote />}
          <PlayButtons disabled={disabled || fouledOut(player) || player.participation === 'dnp'} onPlay={onPlay} />
          {receipt}
          <Button variant="secondary" className="min-h-11 w-full shrink-0" onClick={() => onSelect(null)}>Choose another player</Button>
        </>}
      </DialogContent>
    </Dialog>
  </div>
  return <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(19rem,22rem)_minmax(0,1fr)] lg:gap-5">
    {roster('home')}
    <ActionPad player={player} team={team} side={team === view.away ? 'away' : 'home'} disabled={disabled} readOnly={readOnly} receipt={receipt} onPlay={onPlay} onClear={() => onSelect(null)} onParticipation={onParticipation} />
    {roster('away')}
    {!player && <div className="md:col-span-2 lg:hidden">{receipt}</div>}
  </div>
}
