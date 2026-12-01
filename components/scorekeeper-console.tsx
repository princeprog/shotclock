'use client'

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDownIcon, ChevronRightIcon, LinkIcon, ListOrderedIcon, PauseIcon, PencilIcon, PlayIcon, TimerIcon, Undo2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from 'cn'
import { FinalBoxScore } from '@/components/final-box-score'
import { GameSetup } from '@/components/game-setup'
import { ShotclockLogo } from '@/components/shotclock-logo'
import { LiveBoxScore } from '@/components/live-box-score'
import { deskClock, GameFlowBoard, ScoringWorkspace, type PlayerSelection } from '@/components/scoring-workspace'
import styles from './scorekeeper-console.module.css'
import { ShotClockControls } from '@/components/shot-clock-controls'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Toaster } from '@/components/ui/sonner'
import { liveRequest } from '@/lib/live-request'
import { LiveConnectionStatus } from '@/components/live-connection-status'
import { ClockRecoveryNotice } from '@/components/clock-recovery-notice'
import { clockRemaining, clockServerOffset, clockServerTimestamp, describePlay, deviceId, formatClock, fouledOut, isClockItem, periodLabel, withPending, type LivePlay, type LiveState, type LiveTable, type OutboxItem, type PlayKind } from '@/lib/live-scoring'
import { useHeartbeat, useLiveOutbox } from '@/lib/use-live-outbox'
import { bothClockStart, handleGameClockShortcut, parseGameClock } from '@/lib/clock-controls'
import { ClockNudges } from '@/components/clock-nudges'

const noSubscription = () => () => {}
type Side = 'home' | 'away'
type Tone = 'score' | 'stat' | 'turnover' | 'foul'
const sideAccent: Record<Side, string> = { home: 'bg-[#E67145]', away: 'bg-slate-500' }
const toneChip: Record<Tone, string> = {
  score: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
  stat: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300',
  turnover: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  foul: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
}
const actions: { kind: PlayKind; points?: number; label: string; tone: Tone }[] = [
  { kind: 'points', points: 1, label: '+1', tone: 'score' }, { kind: 'points', points: 2, label: '+2', tone: 'score' }, { kind: 'points', points: 3, label: '+3', tone: 'score' },
  { kind: 'rebound', label: 'REB', tone: 'stat' }, { kind: 'assist', label: 'AST', tone: 'stat' }, { kind: 'steal', label: 'STL', tone: 'stat' }, { kind: 'block', label: 'BLK', tone: 'stat' },
  { kind: 'turnover', label: 'TO', tone: 'turnover' }, { kind: 'foul', label: 'FOUL', tone: 'foul' },
]
// The browser keeps the device ID and the queue of unsent plays, so the console renders only after hydration.
export function ScorekeeperConsole({ gameId }: { gameId: string }) {
  const hydrated = useSyncExternalStore(noSubscription, () => true, () => false)
  return hydrated ? <Console gameId={gameId} /> : <ConsoleSkeleton />
}

function ConsoleSkeleton() {
  return <main role="status" aria-label="Loading the game" className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 sm:p-6"><Skeleton className="h-10 w-64" /><Skeleton className="h-44 w-full rounded-xl" /><div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-72 rounded-xl" /><Skeleton className="h-72 rounded-xl" /></div></main>
}

function Console({ gameId }: { gameId: string }) {
  const client = useQueryClient()
  const path = `games/${gameId}/live`
  const key = ['league', path]
  const [device] = useState(() => deviceId())
  const [selected, setSelected] = useState<PlayerSelection>(null)
  const [freshPlayId, setFreshPlayId] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'period' | 'finish' | 'claim' | 'clock' | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [boxOpen, setBoxOpen] = useState(false)
  const [compact, setCompact] = useState(false)
  const clockStripRef = useRef<HTMLDivElement>(null)
  // A poll that started before a play was saved must not replace the newer state the play returned. With a clock
  // operator the clocks change on another device, so the console polls every second instead of every five.
  const live = useQuery({ queryKey: key, retry: false, refetchInterval: (query) => query.state.data?.table?.mode === 'split' ? 1000 : 5000, refetchOnMount: 'always', refetchOnReconnect: 'always', refetchOnWindowFocus: 'always',
    queryFn: () => liveRequest(path, client) })
  const saved = live.data
  const isScorer = saved?.status === 'live' && saved.scorer?.deviceId === device
  const split = saved?.table?.mode === 'split'
  // On a one-person table the scorer also runs both clocks. On a two-person table the clock operator does.
  const runsClocks = isScorer && !split
  const { outbox, setOutbox, online, syncProblem, inFlight, recovery, clearRecovery } = useLiveOutbox({ gameId, role: 'scorer', device, client, enabled: isScorer, state: saved })
  useHeartbeat(gameId, client, device, isScorer && split && online)
  const view = saved ? withPending(saved, outbox) : null
  const serverOffset = clockServerOffset(saved?.clock ?? null, live.dataUpdatedAt)
  const lastClock = [...outbox].reverse().find((item) => item.type === 'clock')
  const clockReadAt = lastClock?.type === 'clock' ? Date.parse(lastClock.at) - serverOffset : live.dataUpdatedAt
  const remaining = view ? clockRemaining(view.clock, clockReadAt, now) : 0
  const running = !!view?.clock?.running && remaining > 0
  const clockRef = useRef({ running, remaining })
  const epochRef = useRef(saved?.table?.clockEpoch)
  const offsetRef = useRef(serverOffset)

  useEffect(() => {
    // The compact bar appears once the clock strip scrolls away, so both clocks stay in reach.
    const node = clockStripRef.current
    if (!node || saved?.status !== 'live') return
    const observer = new IntersectionObserver(([entry]) => setCompact(entry.intersectionRatio < 1 && entry.boundingClientRect.top < 0), { threshold: 1 })
    observer.observe(node)
    return () => observer.disconnect()
  }, [saved?.status])
  // The receipt's orange wash confirms a play this device just recorded, once.
  useEffect(() => {
    if (!freshPlayId) return
    const timer = window.setTimeout(() => setFreshPlayId(null), 1400)
    return () => window.clearTimeout(timer)
  }, [freshPlayId])
  useEffect(() => { clockRef.current = { running, remaining }; epochRef.current = saved?.table?.clockEpoch; offsetRef.current = serverOffset })

  // The clock ticks locally. When the clock holder's clock reaches zero it stops itself, like a horn.
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => {
      setNow(Date.now())
      if (runsClocks && clockRef.current.running && clockRef.current.remaining <= 100) {
        clockRef.current = { running: false, remaining: 0 }
        setOutbox((current) => [...current, { type: 'clock', running: false, remainingMs: 0, at: clockServerTimestamp(offsetRef.current), epoch: epochRef.current }])
      }
    }, 100)
    return () => window.clearInterval(timer)
  }, [running, runsClocks, setOutbox])

  const direct = useMutation({
    mutationFn: ({ action, body }: { action: 'start' | 'claim' | 'period' | 'finish'; body: object }) => liveRequest(`${path}/${action}`, client, 'POST', { deviceId: device, ...body }),
    onSuccess: (result, { action }) => {
      client.setQueryData(key, result)
      setDialog(null)
      if (action === 'finish') toast.success('Final score saved.')
      if (action === 'claim') toast.success('You’re scoring this game now.')
    },
    onError: (error) => toast.error(error.message),
  })
  const tableMode = useMutation({
    mutationFn: (mode: LiveTable['mode']) => liveRequest(`${path}/table`, client, 'POST', { deviceId: device, mode }),
    onSuccess: (result, mode) => {
      client.setQueryData(key, result)
      toast.success(mode === 'split' ? 'Send the clock link to your clock operator.' : 'This device runs the clocks again.')
    },
    onError: (error) => toast.error(error.message),
  })

  function enqueue(item: OutboxItem) { setOutbox((current) => [...current, isClockItem(item) ? { ...item, epoch: item.epoch ?? epochRef.current } : item]) }
  function record(kind: PlayKind, points?: number, teamId?: string) {
    if (!view) return
    const team = teamId ?? selected?.teamId
    if (!team) return
    // A fouled-out player gets no more plays; the pad is disabled, and this guards against a stale tap.
    const player = kind === 'timeout' ? undefined : [...view.home.players, ...view.away.players].find((item) => item.rosterId === selected?.rosterId)
    if (player && fouledOut(player)) return
    // The player stays selected, so several plays in a row for the same player need one tap each.
    const id = crypto.randomUUID()
    setFreshPlayId(id)
    enqueue({ type: 'play', play: { id, kind, ...(points ? { points } : {}), seasonTeamId: team, ...(kind !== 'timeout' && selected ? { rosterId: selected.rosterId } : {}), period: view.period, clockMs: Math.round(remaining), recordedAt: new Date().toISOString() } })
  }
  // An unsent play is simply removed from the queue; a sent one is undone on the server.
  function undo(play: LivePlay) {
    const index = outbox.findIndex((item) => item.type === 'play' && item.play.id === play.id)
    if (index >= inFlight.current && index !== -1) setOutbox((current) => current.filter((item) => !(item.type === 'play' && item.play.id === play.id)))
    else enqueue({ type: 'void', eventId: play.id })
  }
  function setClock(nextRunning: boolean, remainingMs = Math.round(remaining)) {
    const at = clockServerTimestamp(serverOffset)
    enqueue({ type: 'clock', running: nextRunning, remainingMs, at })
    setNow(Date.parse(at) - serverOffset)
  }

  useEffect(() => {
    if (!runsClocks || boxOpen || dialog !== null) return
    const onKey = (event: KeyboardEvent) => handleGameClockShortcut(event, () => {
      const current = clockRef.current
      if (!current.running && current.remaining <= 0) return
      clockRef.current = { ...current, running: !current.running }
      setOutbox((items) => [...items, { type: 'clock', running: !current.running, remainingMs: Math.round(current.remaining), at: clockServerTimestamp(offsetRef.current), epoch: epochRef.current }])
    })
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [runsClocks, boxOpen, dialog, setOutbox])

  if (live.isError && !saved) return <main className="mx-auto w-full max-w-3xl p-6"><Alert variant="destructive"><AlertTitle>Couldn’t load this game</AlertTitle><AlertDescription><p>{live.error.message}</p><div className="mt-3 flex gap-2"><Button variant="outline" size="sm" onClick={() => void live.refetch()}>Try again</Button><Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/scorekeeping" />}>Back to games</Button></div></AlertDescription></Alert></main>
  if (!view || !saved) return <ConsoleSkeleton />

  const label = periodLabel(view.period, view.format.periodCount)
  const regulationDone = view.period >= view.format.periodCount
  const tied = view.home.score === view.away.score
  const busy = direct.isPending || outbox.length > 0 || !online
  const isLive = view.status === 'live'
  const canRecord = isScorer

  const context = [view.leagueName, view.divisionName, view.venueName].filter(Boolean).join(' · ')
  const shot = view.shotClock
  const shotMs = shot ? clockRemaining(shot, Date.parse(shot.serverTime) - serverOffset, now) : 0
  function startBoth() {
    if (!runsClocks) return
    const at = clockServerTimestamp(serverOffset)
    const commands = bothClockStart({ remainingMs: remaining, running }, shot && { ...shot, remainingMs: shotMs }, at, saved?.table?.clockEpoch)
    if (commands.length) {
      setOutbox((items) => [...items, ...commands])
      setNow(Date.parse(at) - serverOffset)
    }
  }
  function reconcileClocks(gameMs: number, possessionMs: number | null) {
    if (!runsClocks || running) return
    const at = clockServerTimestamp(serverOffset)
    setOutbox((items) => [...items,
      { type: 'clock', running: false, remainingMs: gameMs, at, epoch: saved?.table?.clockEpoch },
      ...(shot && possessionMs !== null ? [{ type: 'shot-clock' as const, commandId: crypto.randomUUID(), running: false, remainingMs: possessionMs, visible: shot.visible, at, epoch: saved?.table?.clockEpoch }] : []),
    ])
  }
  const changeShot = (change: { running: boolean; remainingMs: number; visible: boolean }) => {
    if (shot) enqueue({ type: 'shot-clock', commandId: crypto.randomUUID(), ...change, at: clockServerTimestamp(serverOffset) })
  }
  const periodName = view.period <= view.format.periodCount && [2, 4].includes(view.format.periodCount)
    ? `${['1st', '2nd', '3rd', '4th'][view.period - 1]} ${view.format.periodCount === 2 ? 'half' : 'quarter'}`
    : label

  return <main className={styles.desk}>
    <header className="border-b bg-card">
      <div className="mx-auto flex min-h-16 max-w-[88rem] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:px-6 lg:px-8">
        <nav aria-label="Scorekeeping navigation" className="flex w-full items-center gap-2.5 sm:w-auto">
          <ShotclockLogo /><ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
          <Link href="/scorekeeping" className="inline-flex min-h-11 items-center text-sm font-medium text-muted-foreground hover:text-foreground">Games</Link>
          <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
        </nav>
        <div className="min-w-0 flex-1">
          <h1 className="text-base leading-tight font-semibold tracking-tight break-words">{view.home.name} vs {view.away.name}</h1>
          <p className="hidden text-sm text-muted-foreground md:block">{context}</p>
        </div>
        <LiveConnectionStatus online={online} pending={outbox.length} failed={live.isError || !!syncProblem}
          receivedAt={saved.timing?.receivedAt} runningLocally={runsClocks && running} />
        {isLive && <Button variant="outline" className="min-h-11 px-3" onClick={() => setBoxOpen(true)}><ListOrderedIcon aria-hidden="true" data-icon="inline-start" />Box score</Button>}
      </div>
    </header>
    <div className="mx-auto flex w-full max-w-[88rem] flex-col gap-4 px-3 py-4 sm:px-6 lg:gap-5 lg:px-8 lg:py-5">
    {recovery && <ClockRecoveryNotice recovery={recovery} gameMs={remaining} shotMs={shot ? shotMs : null} running={running} canAdjust={runsClocks}
      online={online} failed={live.isError || !!syncProblem} receivedAt={saved.timing?.receivedAt}
      pending={outbox.length > 0} max={(view.period > view.format.periodCount ? view.format.overtimeMinutes : view.format.periodMinutes) * 60000}
      onPause={() => setClock(false)} onApply={reconcileClocks} onConfirm={clearRecovery} />}

    {syncProblem && online && <p role="alert" className="text-sm text-amber-700 dark:text-amber-300">{syncProblem}</p>}

    {view.status === 'scheduled' && <GameSetup view={view} pending={direct.isPending} onStart={(format) => direct.mutate({ action: 'start', body: format })} />}

    {view.status === 'live' && !isScorer && <Alert><TimerIcon /><AlertTitle>{view.scorer ? `${view.scorer.name ?? 'Someone'} is scoring this game on another device` : 'No device is scoring this game'}</AlertTitle><AlertDescription><p>Take over to record plays here. The other device will stop saving plays.{outbox.length ? ` ${outbox.length} unsaved ${outbox.length === 1 ? 'change' : 'changes'} on this device will be sent after you take over.` : ''}</p><div className="mt-3 flex flex-wrap gap-2"><Button size="sm" onClick={() => setDialog('claim')}>Take over scoring</Button>{view.table?.mode === 'split' && <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/scorekeeping/games/${gameId}/clock`} />}>Run the clocks instead</Button>}{outbox.length > 0 && <Button size="sm" variant="ghost" onClick={() => setOutbox([])}>Discard unsaved changes</Button>}</div></AlertDescription></Alert>}

    {isLive && compact && <div className="fixed inset-x-0 top-0 z-30 border-b bg-card px-3 py-1.5 text-card-foreground shadow-sm sm:px-6 lg:px-8" aria-label="Compact scoreboard">
      <div className="mx-auto flex max-w-[88rem] flex-wrap items-center gap-x-3 gap-y-1 sm:gap-x-4">
        <p className="flex min-w-0 items-center gap-2 font-semibold tabular-nums">
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-(--home)" /><span className="truncate">{view.home.name}</span><span className="text-xl">{view.home.score}</span>
          <span className="text-muted-foreground">–</span>
          <span className="text-xl">{view.away.score}</span><span className="truncate">{view.away.name}</span><span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-(--away)" />
        </p>
        <p className="font-semibold tabular-nums"><span className="font-normal text-muted-foreground">{label}</span> {deskClock(remaining)}</p>
        {runsClocks && <Button className="min-h-11" onClick={() => setClock(!running)} disabled={!running && remaining === 0}>{running ? <PauseIcon data-icon="inline-start" /> : <PlayIcon data-icon="inline-start" />}<span className="sr-only sm:not-sr-only">{running ? 'Pause game clock' : 'Start game clock'}</span></Button>}
        {runsClocks && shot && <Button variant="outline" className="min-h-11" disabled={running || remaining <= 0 || shot.running || shotMs <= 0} onClick={startBoth}>Start both clocks</Button>}
        {shot && <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold tabular-nums"><span className="font-normal text-muted-foreground">Shot<span className="hidden sm:inline"> clock</span></span> {Math.ceil(shotMs / 1000)}</p>
          {runsClocks && <>
            <Button variant="outline" className="min-h-11" disabled={!canRecord || (!shot.running && (!running || shotMs <= 0))} onClick={() => changeShot({ running: !shot.running, remainingMs: shotMs, visible: shot.visible })}>{shot.running ? 'Pause' : 'Start'}</Button>
            <Button variant="outline" className="min-h-11" disabled={!canRecord} onClick={() => changeShot({ running: shot.running, remainingMs: shot.fullSeconds * 1000, visible: shot.visible })}>Reset {shot.fullSeconds}s</Button>
            <Button variant="outline" className="min-h-11" disabled={!canRecord} onClick={() => changeShot({ running: shot.running, remainingMs: shot.shortSeconds * 1000, visible: shot.visible })}>Reset {shot.shortSeconds}s</Button>
          </>}
        </div>}
        <Button variant="outline" className="hidden min-h-11 sm:inline-flex lg:ml-auto" onClick={() => setBoxOpen(true)}>Box score</Button>
      </div>
    </div>}
    {isLive && <>
      <section aria-label="Scoreboard">
        <GameFlowBoard view={view}>
          <div ref={clockStripRef} className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t bg-muted/40 px-4 py-3 sm:px-6 lg:px-8">
            <section aria-label="Game clock controls" className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div>
                <p className="flex min-h-6 items-center gap-1 text-sm text-muted-foreground">Game clock · {periodName}
                  {runsClocks && <Button variant="ghost" size="icon-xs" aria-label="Adjust game clock" disabled={running} onClick={() => setDialog('clock')}><PencilIcon /></Button>}
                </p>
                <strong className={cn('text-3xl leading-tight font-bold tracking-tight tabular-nums lg:text-4xl', remaining === 0 && 'text-destructive')}>{deskClock(remaining)}</strong>
              </div>
              {runsClocks && <Button className="min-h-11 px-4 font-semibold" onClick={() => setClock(!running)} disabled={!running && remaining === 0}>{running ? <PauseIcon data-icon="inline-start" /> : <PlayIcon data-icon="inline-start" />}{running ? 'Pause game clock' : 'Start game clock'}</Button>}
              {runsClocks && shot && <Button variant="outline" className="min-h-11" disabled={running || remaining <= 0 || shot.running || shotMs <= 0} onClick={startBoth}>Start both clocks</Button>}
            </section>
            {shot && <Separator orientation="vertical" className="hidden lg:block" />}
            {shot && runsClocks && <ShotClockControls inline remainingMs={shotMs} running={shot.running} gameRunning={running} visible={shot.visible}
              fullSeconds={shot.fullSeconds} shortSeconds={shot.shortSeconds} disabled={!canRecord} onChange={changeShot} />}
            {shot && !runsClocks && <section aria-label="Shot clock">
              <p className="min-h-6 text-sm text-muted-foreground">Shot clock{!shot.visible && ' · Hidden'}</p>
              <strong className={cn('text-3xl leading-tight font-bold tracking-tight tabular-nums lg:text-4xl', shotMs <= 0 && 'text-destructive')}>{Math.ceil(shotMs / 1000)}</strong>
            </section>}
            {split && view.table && <><Separator orientation="vertical" className="hidden lg:block" /><ClockCrew gameId={gameId} table={view.table} /></>}
            {isScorer && <div className="flex flex-col items-start gap-1 lg:ml-auto lg:items-end">
              {!regulationDone || tied
                ? <Button variant="outline" className="min-h-11" disabled={running || busy} onClick={() => setDialog('period')}>{regulationDone ? 'Start overtime' : `End ${label}`}</Button>
                : <Button variant="outline" className="min-h-11" disabled={running || busy} onClick={() => setDialog('finish')}>End game</Button>}
              {(running || busy) && <span className="text-xs text-muted-foreground">{running ? (split ? 'Waiting for the clock to stop' : 'Pause the clock first') : !online ? 'Reconnect first' : 'Saving changes…'}</span>}
            </div>}
          </div>
        </GameFlowBoard>
      </section>
      <ScoringWorkspace view={view} selected={selected} disabled={!canRecord} readOnly={!isScorer} canUndo={canRecord} freshPlayId={freshPlayId} onSelect={setSelected} onPlay={record} onUndo={undo}
        onTimeout={isScorer ? (teamId) => record('timeout', undefined, teamId) : undefined} />
      <Collapsible className="rounded-xl border bg-card">
        <CollapsibleTrigger render={<Button variant="ghost" className="group/history min-h-12 w-full justify-between rounded-xl px-4 text-base font-medium" />}>
          Play history and settings<ChevronDownIcon data-icon="inline-end" className="transition-transform group-data-[panel-open]/history:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent className="grid gap-4 border-t p-4">
          {isScorer && <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-muted-foreground">{split ? 'A clock operator runs the clocks on another device.' : 'This device runs the clocks.'}</p>
            <Button variant="outline" disabled={busy || tableMode.isPending} onClick={() => tableMode.mutate(split ? 'solo' : 'split')}>{split ? 'Take back the clocks' : 'Use a clock operator'}</Button>
          </div>}
          <RecentPlays view={view} canUndo={canRecord} onUndo={undo} />
        </CollapsibleContent>
      </Collapsible>
    </>}
    {view.status === 'completed' && <FinalBoxScore view={view} />}
    </div>

    <LiveBoxScore view={view} clock={deskClock(remaining)} open={boxOpen && view.status === 'live'} onOpenChange={setBoxOpen} />
    <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open && !direct.isPending) setDialog(null) }}>
      <DialogContent className="sm:max-w-md">
        {dialog === 'period' && <Confirm title={regulationDone ? 'Start overtime?' : `End ${label}?`} body={regulationDone ? `The score is tied, so the game goes to overtime with a ${view.format.overtimeMinutes}-minute clock.` : `The clock resets for ${periodLabel(view.period + 1, view.format.periodCount)} and team fouls start again.`} action={regulationDone ? 'Start overtime' : 'End period'} pending={direct.isPending} onConfirm={() => direct.mutate({ action: 'period', body: {} })} onCancel={() => setDialog(null)} />}
        {dialog === 'finish' && <Confirm title="End the game?" body={`Final score: ${view.home.name} ${view.home.score}, ${view.away.name} ${view.away.score}. The result and player stats are saved and standings update.`} action="End game" pending={direct.isPending} onConfirm={() => direct.mutate({ action: 'finish', body: {} })} onCancel={() => setDialog(null)} />}
        {dialog === 'claim' && <Confirm title="Take over scoring?" body="This device becomes the only one that can record plays. The other device stops saving plays immediately." action="Take over" pending={direct.isPending} onConfirm={() => direct.mutate({ action: 'claim', body: {} })} onCancel={() => setDialog(null)} />}
        {dialog === 'clock' && <ClockForm remaining={remaining} max={(view.period > view.format.periodCount ? view.format.overtimeMinutes : view.format.periodMinutes) * 60000} onSave={(ms) => { setClock(false, ms); setDialog(null) }} onCancel={() => setDialog(null)} />}
      </DialogContent>
    </Dialog>
    {/* The console renders outside the app shell, so it mounts its own toasts for saves and sync problems. */}
    <Toaster />
  </main>
}

// The short label and colour of a recorded play, matching the action buttons.
function playChip(play: LivePlay) {
  const action = actions.find((item) => item.kind === play.kind && (play.kind !== 'points' || item.points === play.points))
  return { label: action?.label ?? (play.kind === 'points' ? `+${play.points}` : 'TIMEOUT'), tone: action?.tone }
}

function RecentPlays({ view, canUndo, onUndo }: { view: LiveState; canUndo: boolean; onUndo: (play: LivePlay) => void }) {
  const sideOf = (id: string | null): Side | null => id === view.home.seasonTeamId ? 'home' : id === view.away.seasonTeamId ? 'away' : null
  const plays = view.plays.slice(0, 12)
  return <Card className="gap-0 py-0">
    <CardHeader className="border-b py-3 [.border-b]:pb-3"><CardTitle><h2 className="text-base font-semibold">Recent plays</h2></CardTitle></CardHeader>
    {plays.length ? <ul className="divide-y">{plays.map((play) => {
      const side = sideOf(play.seasonTeamId)
      const chip = playChip(play)
      return <li key={play.id} className={cn('flex items-center gap-3 px-4 py-2.5 text-sm', play.voided && 'text-muted-foreground')}>
        <span className="w-20 shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{periodLabel(play.period, view.format.periodCount)} {play.clockMs !== null ? formatClock(play.clockMs) : ''}</span>
        {play.kind === 'period_end' ? <span className="min-w-0 flex-1 truncate font-medium text-muted-foreground">End of {periodLabel(play.period, view.format.periodCount)}</span> : <>
          <span className={cn('w-16 shrink-0 rounded-md px-1.5 py-0.5 text-center text-[11px] font-semibold tabular-nums', play.voided || !chip.tone ? 'bg-muted text-muted-foreground' : toneChip[chip.tone])}>{chip.label}</span>
          <span className={cn('flex min-w-0 flex-1 items-center gap-2', play.voided && 'line-through')}>
            <span className="truncate">{play.player ?? 'Team timeout'}</span>
            {side && <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground"><span aria-hidden="true" className={cn('size-1.5 rounded-full', sideAccent[side])} />{(side === 'home' ? view.home : view.away).name}</span>}
          </span>
        </>}
        {play.pending && <span className="text-xs text-muted-foreground">Waiting</span>}
        {canUndo && !play.voided && play.kind !== 'period_end' && <Button variant="ghost" size="icon-xs" aria-label={`Undo ${describePlay(play)}`} onClick={() => onUndo(play)}><Undo2Icon /></Button>}
      </li>
    })}</ul> : <p className="px-4 py-6 text-center text-sm text-muted-foreground">Plays appear here as you record them.</p>}
  </Card>
}

// Who runs the clocks on a two-person table, and the link that opens the clock screen on their device.
function ClockCrew({ gameId, table }: { gameId: string; table: LiveTable }) {
  const operator = table.clockOperator
  async function copyLink() {
    const url = new URL(`/scorekeeping/games/${gameId}/clock`, window.location.origin).toString()
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Clock link copied')
    } catch {
      toast.error(`Couldn’t copy the link. Open ${url} on the clock device.`)
    }
  }
  return <section aria-label="Clock operator" className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
    <div className="min-w-0">
      <p className="min-h-6 text-sm text-muted-foreground">Clock operator</p>
      {operator
        ? <p role="status" className="flex items-center gap-2 font-semibold"><span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', operator.connected ? 'bg-emerald-500' : 'bg-amber-500')} />
          <span className="truncate">{operator.name ?? 'Another device'}</span><span className="font-normal text-muted-foreground">{operator.connected ? 'Connected' : 'Not responding'}</span></p>
        : <p role="status" className="font-semibold">Waiting for a clock operator</p>}
    </div>
    {(!operator || !operator.connected) && <Button type="button" variant="outline" className="min-h-11" onClick={() => void copyLink()}><LinkIcon data-icon="inline-start" />Copy clock link</Button>}
  </section>
}

function Confirm({ title, body, action, pending, onConfirm, onCancel }: { title: string; body: string; action: string; pending: boolean; onConfirm: () => void; onCancel: () => void }) {
  return <>
    <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{body}</DialogDescription></DialogHeader>
    <DialogFooter><Button variant="outline" disabled={pending} onClick={onCancel}>Cancel</Button><Button disabled={pending} onClick={onConfirm}>{pending ? 'Saving…' : action}</Button></DialogFooter>
  </>
}

export function ClockForm({ remaining, max, onSave, onCancel }: { remaining: number; max: number; onSave: (ms: number) => void; onCancel: () => void }) {
  const [minutes, setMinutes] = useState(String(Math.floor(remaining / 60000)))
  const [seconds, setSeconds] = useState((Math.floor((remaining % 60000) / 100) / 10).toFixed(1))
  const total = parseGameClock(minutes, seconds, max)
  const invalid = total === null
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); if (total !== null) onSave(total) }
  function adjust(ms: number) {
    setMinutes(String(Math.floor(ms / 60000)))
    setSeconds(((ms % 60000) / 1000).toFixed(1))
  }
  return <form onSubmit={submit} className="flex flex-col gap-4">
    <DialogHeader><DialogTitle>Adjust the clock</DialogTitle><DialogDescription>Match the official clock. The period is {formatClock(max)} long.</DialogDescription></DialogHeader>
    <div className="grid grid-cols-2 gap-3">
      <Field><FieldLabel htmlFor="clock-minutes">Minutes</FieldLabel><Input id="clock-minutes" type="number" inputMode="numeric" min={0} max={Math.floor(max / 60000)} step={1} required aria-invalid={invalid} value={minutes} onChange={(event) => setMinutes(event.target.value)} autoFocus /></Field>
      <Field><FieldLabel htmlFor="clock-seconds">Seconds</FieldLabel><Input id="clock-seconds" type="number" inputMode="decimal" min={0} max={59.9} step={0.1} required aria-invalid={invalid} value={seconds} onChange={(event) => setSeconds(event.target.value)} /></Field>
    </div>
    <ClockNudges value={total} max={max} onChange={adjust} />
    {invalid && <p role="alert" className="text-sm text-destructive">Enter a time from zero to {formatClock(max)}, with seconds from 0 to 59.9.</p>}
    <DialogFooter><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={invalid}>Set clock</Button></DialogFooter>
  </form>
}

