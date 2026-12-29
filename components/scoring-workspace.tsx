'use client'

import { useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { ChevronRightIcon, TimerIcon, Undo2Icon } from 'lucide-react'
import { cn } from 'cn'
import { LineScore } from '@/components/live-box-score'
import { sideColor, type Side } from '@/components/side-color'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { describePlay, FOUL_LIMIT, formatClock, fouledOut, periodLabel, type LivePlay, type LivePlayer, type LiveState, type LiveTeam, type PlayKind } from '@/lib/live-scoring'
import { COURT_SIZE, type Lineup } from '@/lib/on-court'
import styles from './scorekeeper-console.module.css'

export type PlayerSelection = { teamId: string; rosterId: string } | null
export type PlayEntry = { kind: PlayKind; points?: number; teamId: string; rosterId?: string }

// Points and fouls sit on every roster row. The rest are one tap away, behind the player's name.
export const shots = [1, 2, 3] as const
export const otherPlays = [['rebound', 'Rebound'], ['assist', 'Assist'], ['steal', 'Steal'], ['block', 'Block'], ['turnover', 'Turnover']] as const
const totals = [['points', 'PTS', 'Points'], ['rebounds', 'REB', 'Rebounds'], ['assists', 'AST', 'Assists'], ['steals', 'STL', 'Steals'], ['blocks', 'BLK', 'Blocks'], ['turnovers', 'TO', 'Turnovers'], ['fouls', 'PF', 'Personal fouls']] as const
// Shorter rosters are quicker to scan than to search.
const SEARCH_FROM = 16
const listHeading = 'px-4 pt-3 pb-1 select-none text-xs font-semibold text-muted-foreground tabular-nums'
const panelClass = 'min-w-0 gap-0 rounded-xl border py-0 shadow-xs ring-0 [--card-spacing:1rem] lg:[--card-spacing:1.25rem]'

export function deskClock(ms: number) {
  const time = formatClock(ms)
  return time.includes(':') ? time.padStart(5, '0') : time
}

function TeamScore({ team, side, threshold }: { team: LiveTeam; side: Side; threshold: number }) {
  const away = side === 'away'
  // The name has its own line, so a long one never squeezes the score or the fouls.
  return <div className={cn('flex min-w-0 flex-col gap-3', away ? 'items-end text-right' : 'items-start')}>
    <div className="max-w-full min-w-0">
      <h2 className={cn('flex min-w-0 items-center gap-2 text-xl leading-tight font-semibold tracking-tight max-[374px]:text-base lg:text-2xl', away && 'flex-row-reverse')}>
        <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', sideColor[side])} /><span className="min-w-0 wrap-anywhere">{team.name}</span>
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{away ? 'Away' : 'Home'}{team.inBonus && <span className="ml-2 font-medium text-success-ink">In bonus</span>}</p>
    </div>
    <div className={cn('flex items-center gap-2 sm:gap-4', away && 'flex-row-reverse')}>
      <strong aria-live="polite" className="text-5xl leading-none font-bold tracking-tight tabular-nums max-[374px]:text-4xl lg:text-6xl">{team.score}</strong>
      <span title={`Team fouls · opponent bonus at ${threshold}`} className={cn('inline-flex min-w-12 shrink-0 flex-col items-center rounded-lg border px-2 py-1.5 lg:min-w-16 lg:py-2', team.teamFouls >= threshold ? 'border-warning/40 bg-warning-wash text-warning-ink' : 'border-border/70 bg-muted/40 text-muted-foreground')}>
        <span className="sr-only">{team.name}: {team.teamFouls} team fouls{team.teamFouls >= threshold ? ', opponent in bonus' : ''}</span>
        <span aria-hidden="true" className="text-xs leading-none font-semibold tracking-wider">TF</span>
        <strong aria-hidden="true" className={cn('mt-1 text-2xl leading-none font-bold tabular-nums lg:text-4xl', team.teamFouls < threshold && 'text-foreground')}>{team.teamFouls}</strong>
      </span>
    </div>
  </div>
}

export function GameFlowBoard({ view, children }: { view: LiveState; children?: ReactNode }) {
  return <Card className="gap-0 rounded-xl border py-0 shadow-xs ring-0">
    <div className="grid grid-cols-2 items-center gap-x-6 gap-y-4 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,20rem)_minmax(0,1fr)] sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(14rem,26rem)_minmax(0,1fr)] lg:gap-x-10 lg:px-8">
      <TeamScore team={view.home} side="home" threshold={view.format.bonusFouls} />
      <div className="col-span-2 sm:col-span-1 sm:col-start-2 sm:row-start-1"><LineScore view={view} total={false} /></div>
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

const nameAndNumber = (player: LivePlayer) => player.jersey === null ? player.name : `${player.name}, number ${player.jersey}`
// The player's button in the on-court list, so focus can follow them there.
const courtId = (rosterId: string | null) => `on-court-${rosterId}`

function PlayerSummary({ player }: { player: LivePlayer }) {
  const out = fouledOut(player)
  return <>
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
}

function PlayerRow({ player, teamId, disabled, fresh, onPlay, onOpen }: {
  player: LivePlayer; teamId: string; disabled: boolean; fresh: boolean; onPlay: (play: PlayEntry) => void; onOpen: () => void
}) {
  const out = fouledOut(player)
  const who = nameAndNumber(player)
  return <li className={cn(styles.player, fresh && styles.fresh)}>
    <Button id={courtId(player.rosterId)} variant="ghost" aria-haspopup="dialog" disabled={disabled} onClick={onOpen} className="h-auto min-h-11 w-full min-w-0 justify-start gap-3 px-2 py-1.5 text-left text-base whitespace-normal">
      <PlayerSummary player={player} /><ChevronRightIcon aria-hidden="true" className="text-muted-foreground" />
    </Button>
    <div role="group" aria-label={`Record a play for ${who}`} className={styles.plays}>
      {shots.map((points) => <Button key={points} variant="secondary" disabled={disabled || out} aria-label={`+${points} for ${who}`}
        className="h-11 min-w-0 px-0 text-base font-semibold tabular-nums" onClick={() => onPlay({ kind: 'points', points, teamId, rosterId: player.rosterId })}>+{points}</Button>)}
      <Button variant="outline" disabled={disabled || out} aria-label={`Foul on ${who}`} className={cn('h-11 min-w-0 px-0', styles.foul)}
        onClick={() => onPlay({ kind: 'foul', teamId, rosterId: player.rosterId })}>Foul</Button>
    </div>
  </li>
}

function RosterPanel({ team, side, lineup, disabled, readOnly, freshRosterId, onPlay, onOpen, onSubIn, onTimeout, timeoutLabel = 'Timeout', timeoutDisabled }: {
  timeoutLabel?: string; timeoutDisabled?: boolean
  team: LiveTeam; side: Side; lineup: Lineup; disabled: boolean; readOnly: boolean; freshRosterId: string | null
  onPlay: (play: PlayEntry) => void; onOpen: (player: PlayerSelection) => void; onSubIn: (player: LivePlayer) => void; onTimeout?: (teamId: string) => void
}) {
  const [query, setQuery] = useState('')
  const searchId = useId()
  const teamId = team.seasonTeamId
  const searchable = !readOnly && team.players.length >= SEARCH_FROM
  const needle = searchable ? query.trim().replace(/^#/, '').toLocaleLowerCase() : ''
  const court = team.players.filter((player) => lineup[player.rosterId])
  const bench = team.players.filter((player) => !lineup[player.rosterId])
  const found = bench.filter((player) => !needle || player.name.toLocaleLowerCase().includes(needle) || String(player.jersey ?? '') === needle)
  return <Card className={cn(panelClass, styles.roster)} data-side={side}>
    <CardHeader className="border-b py-3 [.border-b]:pb-3">
      <CardTitle><h3 className="flex items-center gap-2 text-lg leading-tight font-semibold"><span aria-hidden="true" className={cn('size-2.5 shrink-0 rounded-full', sideColor[side])} />{team.name}</h3></CardTitle>
      <CardDescription>{team.timeouts} {team.timeouts === 1 ? 'timeout' : 'timeouts'} used</CardDescription>
      {onTimeout && teamId && <CardAction className="self-center">
        <Button type="button" variant="outline" className="min-h-11" disabled={disabled || timeoutDisabled} aria-label={`${timeoutLabel} for ${team.name}`} onClick={() => onTimeout(teamId)}><TimerIcon data-icon="inline-start" />{timeoutLabel}</Button>
      </CardAction>}
    </CardHeader>
    {!team.players.length || !teamId ? <p className="px-4 py-8 text-center text-muted-foreground">No players on this roster.</p>
    : readOnly ? <ul aria-label={`${team.name} players`} className="divide-y">{team.players.map((player) => <li key={player.rosterId} className="flex min-h-14 items-center gap-3 px-4 py-1.5"><PlayerSummary player={player} /></li>)}</ul>
    : <>
    <h4 className={listHeading}>On court ({court.length})</h4>
    {court.length ? <ul aria-label={`${team.name} on court`} className="divide-y">{court.map((player) => <PlayerRow key={player.rosterId} player={player} teamId={teamId}
      disabled={disabled} fresh={player.rosterId === freshRosterId} onPlay={onPlay} onOpen={() => onOpen({ teamId, rosterId: player.rosterId })} />)}</ul>
      : <p className="px-4 py-4 text-muted-foreground">Tap Sub in for the players on the court.</p>}
    {bench.length > 0 && <h4 className={cn(listHeading, 'border-t')}>Bench ({bench.length})</h4>}
    {searchable && <search className="border-b px-4 py-3"><Field className="gap-1.5"><FieldLabel htmlFor={searchId} className="sr-only">Search {team.name} bench</FieldLabel>
      <Input id={searchId} name={`roster-${side}`} type="search" placeholder="Find player or jersey…" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
        className="min-h-12" value={query} onChange={(event) => setQuery(event.target.value)} />
    </Field></search>}
    {found.length > 0 ? <ul aria-label={`${team.name} bench`} className="divide-y">{found.map((player) => <li key={player.rosterId} className="flex min-h-14 items-center gap-3 px-4 py-1.5">
      <PlayerSummary player={player} />
      {!fouledOut(player) && <Button variant="outline" className="h-11 shrink-0" disabled={disabled} aria-label={`Sub in ${nameAndNumber(player)}`} onClick={() => onSubIn(player)}>Sub in</Button>}
    </li>)}</ul> : bench.length > 0 && <p className="px-4 py-6 text-center text-muted-foreground">No bench players match your search.</p>}
    </>}
  </Card>
}

// With five already on the court, a substitute replaces one of them.
function SubstituteDialog({ incoming, court, disabled, onChoose, onClose, finalFocus }: {
  incoming: LivePlayer | null; court: LivePlayer[]; disabled: boolean; onChoose: (outId: string) => void; onClose: () => void; finalFocus: () => HTMLElement | true
}) {
  return <Dialog open={!!incoming} onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogContent finalFocus={finalFocus} className="flex max-h-[92dvh] flex-col gap-4 overflow-y-auto p-5">
      {incoming && <>
        <DialogHeader className="pr-8">
          <DialogTitle className="text-lg leading-tight font-semibold wrap-anywhere">Who comes out for {incoming.name}?</DialogTitle>
          <DialogDescription>Tap the player going to the bench.</DialogDescription>
        </DialogHeader>
        <div className={cn('grid gap-2', styles.statPad)}>
          {court.map((player) => <Button key={player.rosterId} variant="outline" disabled={disabled} aria-label={`${nameAndNumber(player)} comes out`}
            className="h-auto min-h-14 justify-start gap-3 px-3 py-1.5 text-left text-base whitespace-normal" onClick={() => onChoose(player.rosterId)}><PlayerSummary player={player} /></Button>)}
        </div>
      </>}
    </DialogContent>
  </Dialog>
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

const now = () => performance.now()

// Phones show one team at a time; anything wider fits both rosters.
const phoneQuery = '(max-width: 767px)'
const subscribePhone = (callback: () => void) => {
  const media = window.matchMedia(phoneQuery)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}
const phoneSnapshot = () => window.matchMedia(phoneQuery).matches

export function ScoringWorkspace({ view, lineup, selected, disabled, readOnly, freshPlayId, onSelect, onPlay, onSubstitute, onTimeout, timeoutLabel, timeoutDisabled }: {
  timeoutLabel?: string; timeoutDisabled?: boolean
  view: LiveState; lineup: Lineup; selected: PlayerSelection; disabled: boolean; readOnly: boolean; freshPlayId: string | null
  onSelect: (value: PlayerSelection) => void; onPlay: (play: PlayEntry) => void; onSubstitute: (inId: string, outId?: string) => void; onTimeout?: (teamId: string) => void
}) {
  const phone = useSyncExternalStore(subscribePhone, phoneSnapshot, () => false)
  const [phoneSide, setPhoneSide] = useState<Side>('home')
  // After a dialog closes or a player moves, the second tap of a double tap must not land on whoever is now under it.
  const lastMove = useRef(-Infinity)
  const settled = () => now() - lastMove.current > 350
  const [incoming, setIncoming] = useState<{ side: Side; rosterId: string } | null>(null)
  const subbedIn = useRef<string | null>(null)
  const incomingPlayer = incoming && !readOnly ? view[incoming.side].players.find((player) => player.rosterId === incoming.rosterId) ?? null : null
  const court = (side: Side) => view[side].players.filter((player) => lineup[player.rosterId])
  function subIn(side: Side, rosterId: string) {
    if (!settled()) return
    lastMove.current = now()
    subbedIn.current = null
    if (court(side).length >= COURT_SIZE) return setIncoming({ side, rosterId })
    onSubstitute(rosterId)
    // The button they tapped is gone, so focus follows the player onto the court.
    requestAnimationFrame(() => document.getElementById(courtId(rosterId))?.focus({ preventScroll: true }))
  }
  function takeOut(outId: string) {
    if (!incoming || !settled()) return
    lastMove.current = now()
    subbedIn.current = incoming.rosterId
    onSubstitute(incoming.rosterId, outId)
    setIncoming(null)
  }
  const latest = view.plays[0]
  const freshRosterId = latest && !latest.voided && latest.id === freshPlayId ? latest.rosterId : null
  const roster = (side: Side) => <RosterPanel team={view[side]} side={side} lineup={lineup} disabled={disabled} readOnly={readOnly} freshRosterId={freshRosterId}
    onOpen={(player) => { if (settled()) onSelect(player) }} onSubIn={(player) => subIn(side, player.rosterId)} onPlay={(play) => { if (settled()) onPlay(play) }} onTimeout={onTimeout} timeoutLabel={timeoutLabel} timeoutDisabled={timeoutDisabled} />
  return <>
    {phone ? <Tabs value={phoneSide} onValueChange={(value) => { if (value === 'home' || value === 'away') setPhoneSide(value) }} className="gap-3">
      <TabsList aria-label="Team roster" className={cn('grid w-full grid-cols-2 group-data-horizontal/tabs:h-auto', styles.teamTabs)}>
        {(['home', 'away'] as const).map((side) => <TabsTrigger key={side} value={side} className="min-h-12 min-w-0 whitespace-normal"><span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', sideColor[side])} /><span className="min-w-0 break-words">{view[side].name}</span><span className="ml-1 text-base font-semibold tabular-nums">{view[side].score}</span></TabsTrigger>)}
      </TabsList>
      {(['home', 'away'] as const).map((side) => <TabsContent key={side} value={side} keepMounted className="data-[hidden]:hidden">{roster(side)}</TabsContent>)}
    </Tabs> : <div className="grid grid-cols-2 items-start gap-4 lg:gap-5">{roster('home')}{roster('away')}</div>}
    <PlayerDialog view={view} selected={readOnly ? null : selected} disabled={disabled} onClose={() => onSelect(null)}
      onPlay={(play) => { lastMove.current = now(); onPlay(play); onSelect(null) }} />
    <SubstituteDialog incoming={incomingPlayer} court={incoming ? court(incoming.side) : []} disabled={disabled} onChoose={takeOut} onClose={() => setIncoming(null)}
      finalFocus={() => document.getElementById(courtId(subbedIn.current)) ?? true} />
  </>
}
