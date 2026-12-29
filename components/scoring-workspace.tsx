'use client'

import { useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { ChevronRightIcon, TimerIcon, Undo2Icon } from 'lucide-react'
import { cn } from 'cn'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { describePlay, FOUL_LIMIT, formatClock, fouledOut, periodLabel, type LivePlay, type LivePlayer, type LiveState, type LiveTeam, type PlayKind } from '@/lib/live-scoring'
import styles from './scorekeeper-console.module.css'

export type PlayerSelection = { teamId: string; rosterId: string } | null
export type Side = 'home' | 'away'
export type PlayEntry = { kind: PlayKind; points?: number; teamId: string; rosterId?: string }

// Shotclock orange marks the home side, slate the away side, in the scoreboard, the line score and the rosters.
// The fallbacks keep the jersey badge readable if the console stylesheet has not loaded yet.
export const sideColor: Record<Side, string> = { home: 'bg-(--home,#e67145)', away: 'bg-(--away,#64748b)' }
// Points and fouls sit on every roster row. The rest are one tap away, behind the player's name.
export const shots = [1, 2, 3] as const
export const otherPlays = [['rebound', 'Rebound'], ['assist', 'Assist'], ['steal', 'Steal'], ['block', 'Block'], ['turnover', 'Turnover']] as const
const totals = [['points', 'PTS', 'Points'], ['rebounds', 'REB', 'Rebounds'], ['assists', 'AST', 'Assists'], ['steals', 'STL', 'Steals'], ['blocks', 'BLK', 'Blocks'], ['turnovers', 'TO', 'Turnovers'], ['fouls', 'PF', 'Personal fouls']] as const
// Shorter rosters are quicker to scan than to search.
const SEARCH_FROM = 16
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
        <span title={`Team fouls · opponent bonus at ${threshold}`} className={cn('inline-flex min-w-10 shrink-0 flex-col items-center rounded-md border px-2 py-1', team.teamFouls >= threshold ? 'border-warning/40 bg-warning-wash text-warning-ink' : 'border-border/70 bg-muted/40 text-muted-foreground')}>
          <span className="sr-only">{team.name}: {team.teamFouls} team fouls{team.teamFouls >= threshold ? ', opponent in bonus' : ''}</span>
          <span aria-hidden="true" className="text-[9px] leading-3 font-semibold tracking-wider">TF</span>
          <strong aria-hidden="true" className={cn('text-base leading-5 font-semibold tabular-nums', team.teamFouls < threshold && 'text-foreground')}>{team.teamFouls}</strong>
        </span>
        <h2 className={cn('flex min-w-0 items-center gap-2 pt-1 text-xl leading-tight font-semibold tracking-tight lg:text-2xl', away && 'flex-row-reverse')}>
          <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', sideColor[side])} /><span className="min-w-0 break-words [overflow-wrap:anywhere]">{team.name}</span>
        </h2>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{away ? 'Away' : 'Home'}{team.inBonus && <span className="ml-2 font-medium text-success-ink">In bonus</span>}</p>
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

// The most recent play, with Undo. It stays at the bottom of the screen while the rosters scroll.
export function LastPlayBar({ view, canUndo, freshPlayId, onUndo, onShowPlays }: {
  view: LiveState; canUndo: boolean; freshPlayId: string | null; onUndo: (play: LivePlay) => void; onShowPlays: () => void
}) {
  const play = view.plays[0]
  const team = play?.seasonTeamId === view.home.seasonTeamId ? view.home : view.away
  let description = 'No plays recorded yet.'
  if (play?.kind === 'timeout') description = `${team.name} timeout`
  else if (play?.kind === 'period_end') description = `End of ${periodLabel(play.period, view.format.periodCount)}`
  else if (play?.kind === 'points') description = `${play.player ?? team.name} +${play.points}`
  else if (play) description = `${play.player ?? team.name} · ${describePlay({ ...play, player: null })}`
  return <section aria-label="Last play" className={cn(styles.lastPlay, play && !play.voided && play.id === freshPlayId && styles.confirm)}>
    <p aria-live="polite" className={cn('min-w-0 flex-1 text-sm wrap-anywhere', play?.voided && 'text-muted-foreground line-through')}>
      {play && <span className="text-muted-foreground tabular-nums">{periodLabel(play.period, view.format.periodCount)}{play.clockMs !== null && ` ${deskClock(play.clockMs)}`} · </span>}
      <span className="font-medium">{description}</span>
      {play?.kind === 'points' && !play.voided && <span className="hidden sm:inline"> · {view.home.name} {view.home.score}–{view.away.score} {view.away.name}</span>}
      {play?.voided && <span className="sr-only"> Undone</span>}
    </p>
    {canUndo && play && !play.voided && play.kind !== 'period_end' && <Button variant="outline" className="min-h-11" onClick={() => onUndo(play)}><Undo2Icon data-icon="inline-start" />Undo</Button>}
    <Button variant="outline" className="min-h-11" onClick={onShowPlays}>All plays</Button>
  </section>
}

function PlayerRow({ player, teamId, disabled, readOnly, fresh, onPlay, onOpen }: {
  player: LivePlayer; teamId: string; disabled: boolean; readOnly: boolean; fresh: boolean; onPlay: (play: PlayEntry) => void; onOpen: () => void
}) {
  const out = fouledOut(player)
  const who = player.jersey === null ? player.name : `${player.name}, number ${player.jersey}`
  const details = <>
    <span className={styles.jersey}><span className="sr-only">{player.jersey === null ? 'No number' : 'Number '}</span>{player.jersey ?? <span aria-hidden="true">–</span>}</span>
    <span className="min-w-0 flex-1">
      <span className="block leading-tight font-medium wrap-anywhere">{player.name}</span>
      <span className="mt-0.5 block text-xs font-normal text-muted-foreground tabular-nums">
        <span className="font-semibold text-foreground">{player.points}</span> pts · <span className={cn(out ? 'font-semibold text-destructive' : player.fouls === FOUL_LIMIT - 1 && 'font-semibold text-warning-ink')}>
          {out ? 'Fouled out' : `${player.fouls} ${player.fouls === 1 ? 'foul' : 'fouls'}`}
        </span>
      </span>
    </span>
  </>
  if (readOnly) return <li className={styles.player}><div className="flex min-h-11 min-w-0 items-center gap-3 px-2 text-left">{details}</div></li>
  return <li className={cn(styles.player, fresh && styles.fresh)}>
    <Button variant="ghost" aria-haspopup="dialog" disabled={disabled} onClick={onOpen} className="h-auto min-h-11 w-full min-w-0 justify-start gap-3 px-2 py-1.5 text-left text-base whitespace-normal">
      {details}<ChevronRightIcon aria-hidden="true" className="text-muted-foreground" />
    </Button>
    <div role="group" aria-label={`Record a play for ${who}`} className={styles.plays}>
      {shots.map((points) => <Button key={points} variant="secondary" disabled={disabled || out} aria-label={`+${points} for ${who}`}
        className="h-11 min-w-0 px-0 text-base font-semibold tabular-nums" onClick={() => onPlay({ kind: 'points', points, teamId, rosterId: player.rosterId })}>+{points}</Button>)}
      <Button variant="outline" disabled={disabled || out} aria-label={`Foul on ${who}`} className={cn('h-11 min-w-0 px-0', styles.foul)}
        onClick={() => onPlay({ kind: 'foul', teamId, rosterId: player.rosterId })}>Foul</Button>
    </div>
  </li>
}

function RosterPanel({ team, side, disabled, readOnly, freshRosterId, onPlay, onOpen, onTimeout, timeoutLabel = 'Timeout', timeoutDisabled }: {
  timeoutLabel?: string; timeoutDisabled?: boolean
  team: LiveTeam; side: Side; disabled: boolean; readOnly: boolean; freshRosterId: string | null
  onPlay: (play: PlayEntry) => void; onOpen: (player: PlayerSelection) => void; onTimeout?: (teamId: string) => void
}) {
  const [query, setQuery] = useState('')
  const searchId = useId()
  const teamId = team.seasonTeamId
  const searchable = team.players.length >= SEARCH_FROM
  const needle = searchable ? query.trim().replace(/^#/, '').toLocaleLowerCase() : ''
  const players = team.players.filter((player) => !needle || player.name.toLocaleLowerCase().includes(needle) || String(player.jersey ?? '') === needle)
  return <Card className={cn(panelClass, styles.roster)} data-side={side}>
    <CardHeader className="border-b py-3 [.border-b]:pb-3">
      <CardTitle><h3 className="flex items-center gap-2 text-lg leading-tight font-semibold"><span aria-hidden="true" className={cn('size-2.5 shrink-0 rounded-full', sideColor[side])} />{team.name}</h3></CardTitle>
      <CardDescription>{team.timeouts} {team.timeouts === 1 ? 'timeout' : 'timeouts'} used</CardDescription>
      {onTimeout && teamId && <CardAction className="self-center">
        <Button type="button" variant="outline" className="min-h-11" disabled={disabled || timeoutDisabled} aria-label={`${timeoutLabel} for ${team.name}`} onClick={() => onTimeout(teamId)}><TimerIcon data-icon="inline-start" />{timeoutLabel}</Button>
      </CardAction>}
    </CardHeader>
    {searchable && <search className="border-b px-4 py-3"><Field className="gap-1.5"><FieldLabel htmlFor={searchId} className="sr-only">Search {team.name} roster</FieldLabel>
      <Input id={searchId} name={`roster-${side}`} type="search" placeholder="Find player or jersey…" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
        className="min-h-12" value={query} onChange={(event) => setQuery(event.target.value)} />
    </Field></search>}
    {players.length && teamId ? <ul aria-label={`${team.name} players`} className="divide-y">{players.map((player) => <PlayerRow key={player.rosterId} player={player} teamId={teamId}
      disabled={disabled} readOnly={readOnly} fresh={player.rosterId === freshRosterId} onPlay={onPlay} onOpen={() => onOpen({ teamId, rosterId: player.rosterId })} />)}</ul>
      : <p className="px-4 py-8 text-center text-muted-foreground">{team.players.length ? 'No players match your search.' : 'No players on this roster.'}</p>}
  </Card>
}

// A player's totals and the plays that aren't on their row. Recording one closes it, ready for the next player.
function PlayerDialog({ view, selected, disabled, onPlay, onClose }: {
  view: LiveState; selected: PlayerSelection; disabled: boolean; onPlay: (play: PlayEntry) => void; onClose: () => void
}) {
  const team = [view.home, view.away].find((side) => selected && side.seasonTeamId === selected.teamId)
  const player = team?.players.find((item) => item.rosterId === selected?.rosterId)
  return <Dialog open={!!player} onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogContent className="flex max-h-[92dvh] flex-col gap-4 overflow-y-auto p-5">
      {player && selected && <>
        <DialogHeader className="pr-8">
          <DialogTitle className="text-lg leading-tight font-semibold">{player.jersey !== null && `#${player.jersey} `}{player.name}</DialogTitle>
          <DialogDescription>{team!.name}</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-7 gap-1 rounded-lg border bg-muted/30 px-2 py-3 text-center">
          {totals.map(([key, short, name]) => <div key={key} className="min-w-0">
            <dt className="text-[11px] font-medium text-muted-foreground"><abbr title={name} className="no-underline">{short}</abbr></dt>
            <dd className="mt-1 text-lg leading-none font-semibold tabular-nums">{player[key]}</dd>
          </div>)}
        </dl>
        {fouledOut(player) && <p role="status" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          <span className="font-semibold">Fouled out.</span> No more plays can be recorded. Undo a foul if it was a mistake.
        </p>}
        <div className={cn('grid grid-cols-2 gap-2', styles.statPad)}>
          {otherPlays.map(([kind, name]) => <Button key={kind} variant="outline" disabled={disabled || fouledOut(player)} className="h-auto min-h-14 text-base font-medium last:col-span-2"
            onClick={() => onPlay({ kind, ...selected })}>{name}</Button>)}
        </div>
      </>}
    </DialogContent>
  </Dialog>
}

// Phones show one team at a time; anything wider fits both rosters.
const phoneQuery = '(max-width: 767px)'
const subscribePhone = (callback: () => void) => {
  const media = window.matchMedia(phoneQuery)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}
const phoneSnapshot = () => window.matchMedia(phoneQuery).matches

export function ScoringWorkspace({ view, selected, disabled, readOnly, freshPlayId, onSelect, onPlay, onTimeout, timeoutLabel, timeoutDisabled }: {
  timeoutLabel?: string; timeoutDisabled?: boolean
  view: LiveState; selected: PlayerSelection; disabled: boolean; readOnly: boolean; freshPlayId: string | null
  onSelect: (value: PlayerSelection) => void; onPlay: (play: PlayEntry) => void; onTimeout?: (teamId: string) => void
}) {
  const phone = useSyncExternalStore(subscribePhone, phoneSnapshot, () => false)
  const [phoneSide, setPhoneSide] = useState<Side>('home')
  // A double tap in the dialog must not land its second tap on the roster row behind it.
  const dialogTap = useRef(-Infinity)
  const latest = view.plays[0]
  const freshRosterId = latest && !latest.voided && latest.id === freshPlayId ? latest.rosterId : null
  const roster = (side: Side) => <RosterPanel team={view[side]} side={side} disabled={disabled} readOnly={readOnly} freshRosterId={freshRosterId} onOpen={onSelect}
    onPlay={(play) => { if (performance.now() - dialogTap.current > 350) onPlay(play) }} onTimeout={onTimeout} timeoutLabel={timeoutLabel} timeoutDisabled={timeoutDisabled} />
  return <>
    {phone ? <Tabs value={phoneSide} onValueChange={(value) => { if (value === 'home' || value === 'away') setPhoneSide(value) }} className="gap-3">
      <TabsList aria-label="Team roster" className={cn('grid w-full grid-cols-2 group-data-horizontal/tabs:h-auto', styles.teamTabs)}>
        {(['home', 'away'] as const).map((side) => <TabsTrigger key={side} value={side} className="min-h-12 min-w-0 whitespace-normal"><span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', sideColor[side])} /><span className="min-w-0 break-words">{view[side].name}</span><span className="ml-1 text-base font-semibold tabular-nums">{view[side].score}</span></TabsTrigger>)}
      </TabsList>
      {(['home', 'away'] as const).map((side) => <TabsContent key={side} value={side} keepMounted className="data-[hidden]:hidden">{roster(side)}</TabsContent>)}
    </Tabs> : <div className="grid grid-cols-2 items-start gap-4 lg:gap-5">{roster('home')}{roster('away')}</div>}
    <PlayerDialog view={view} selected={readOnly ? null : selected} disabled={disabled} onClose={() => onSelect(null)}
      onPlay={(play) => { dialogTap.current = performance.now(); onPlay(play); onSelect(null) }} />
  </>
}
