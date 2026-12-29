'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDownIcon, ChevronRightIcon, ListOrderedIcon, ClipboardListIcon } from 'lucide-react'
import { toast } from 'sonner'
import { redirect } from 'next/navigation'
import { ClockPanel, type TimeoutControl, type TimeoutPreview } from '@/components/clock-console'
import { ConsoleHelp } from '@/components/console-help'
import { ReportProblem } from '@/components/feedback-dialog'
import { VenueDisplays } from '@/components/venue-displays'
import { useLiveUpdates } from '@/lib/use-venue-clock'
import { useWakeLock } from '@/lib/use-wake-lock'
import { clockKey, clockTime, playTime, readCommands } from '@/lib/clock-queue'
import { reading } from '@/lib/timers'
import { PeriodReview } from '@/components/period-review'
import { periodTransition, tickedPlayers, type PlayedTicks } from '@/lib/period-review'
import { PlayHistory } from '@/components/play-history'
import { Switch } from '@/components/ui/switch'
import { FinalBoxScore } from '@/components/final-box-score'
import { GameSetup } from '@/components/game-setup'
import { ShotclockLogo } from '@/components/shotclock-logo'
import { LiveBoxScore } from '@/components/live-box-score'
import { GameFlowBoard, ScoringWorkspace, type PlayerSelection } from '@/components/scoring-workspace'
import styles from './scorekeeper-console.module.css'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { Toaster } from '@/components/ui/sonner'
import { liveAccessDenied } from '@/lib/live-outbox'
import { liveRequest } from '@/lib/live-request'
import { LiveConnectionStatus } from '@/components/live-connection-status'
import { deviceId, describePlay, isCurrentScorer, fouledOut, isRepeatTap, periodLabel, playTap, undoQueuedPlay, withPending, type LivePlay, type OutboxItem, type PlayKind, type PlayTap } from '@/lib/live-scoring'
import { useLiveOutbox } from '@/lib/use-live-outbox'

const noSubscription = () => () => {}
export function ScorekeeperConsole({ gameId, userId }: { gameId: string; userId: string }) {
  const hydrated = useSyncExternalStore(noSubscription, () => true, () => false)
  return hydrated ? <Console key={`${userId}:${gameId}`} gameId={gameId} userId={userId} /> : <ConsoleSkeleton />
}

function ConsoleSkeleton() {
  return <main role="status" aria-label="Loading the game" className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 sm:p-6"><Skeleton className="h-10 w-64" /><Skeleton className="h-44 w-full rounded-xl" /><div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-72 rounded-xl" /><Skeleton className="h-72 rounded-xl" /></div></main>
}

function Console({ gameId, userId }: { gameId: string; userId: string }) {
  const client = useQueryClient()
  const path = `games/${gameId}/live`
  const key = ['league', path, userId]
  const [device] = useState(() => deviceId())
  const [selected, setSelected] = useState<PlayerSelection>(null)
  const [keepSelected, setKeepSelected] = useState(true)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [freshPlayId, setFreshPlayId] = useState<string | null>(null)
  const lastTap = useRef<PlayTap | null>(null)
  const timeoutControl = useRef<TimeoutControl>(null)
  const [preview, setPreview] = useState<TimeoutPreview | null>(null)
  const requested = useRef<string | null>(null)
  const [dialog, setDialog] = useState<'period' | 'finish' | 'claim' | 'recover' | 'cancel' | null>(null)
  const [reviewedPeriod, setReviewedPeriod] = useState<number | null>(null)
  const [boxOpen, setBoxOpen] = useState(false)
  // Kept here so the finish checklist survives going back to scoring.
  const [ticks, setTicks] = useState<PlayedTicks>({})
  const [compact, setCompact] = useState(false)
  const scoreboardRef = useRef<HTMLDivElement>(null)
  const live = useQuery({ queryKey: key, retry: false, refetchInterval: 5000, refetchOnMount: 'always', refetchOnReconnect: 'always', refetchOnWindowFocus: 'always',
    queryFn: () => liveRequest(path, client, userId) })
  // Never replay the outbox based on a previous visit's cached device assignment.
  const snapshot = live.isFetchedAfterMount && !liveAccessDenied(live.error) ? live.data : undefined
  const saved = snapshot?.role === 'timekeeper' ? undefined : snapshot
  useLiveUpdates(gameId,userId,saved?.status==='live')
  useWakeLock(saved?.status==='live')
  const isScorer = isCurrentScorer(saved, gameId, userId, device)
  const { outbox, setOutbox, online, syncProblem, inFlight, legacyCount, recoverLegacy, rejected, dismissRejected } = useLiveOutbox({ gameId, userId, device, client, enabled: isScorer && live.isSuccess && !live.isFetching })
  const scored = saved ? withPending(saved, outbox) : null
  const clock = scored?.timing && preview?.version === scored.version ? preview : null
  const view = scored && clock && (clock.home || clock.away) ? {
    ...scored, home: { ...scored.home, timeouts: scored.home.timeouts + clock.home },
    away: { ...scored.away, timeouts: scored.away.timeouts + clock.away },
  } : scored
  const solo = isScorer && view?.permissions?.clock !== false && view?.timing?.operator?.userId === userId && view.timing.operator.deviceId === device

  useEffect(() => {
    const link = saved?.linkedTimeout
    if (isScorer && link?.status === 'cancelled' && requested.current === link.id)
      toast.info('Timeout request cancelled. No timeout was charged.', { id: 'timeout-cancelled' })
    requested.current = link?.status === 'pending' ? link.id : null
  }, [saved?.linkedTimeout, isScorer])

  useEffect(() => {
    // Keep scores visible when the main scoreboard scrolls away.
    const node = scoreboardRef.current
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

  const direct = useMutation({
    mutationFn: ({ action, body }: { action: 'start' | 'claim' | 'cancel' | 'period' | 'finish'; body: object }) => liveRequest(`${path}/${action}`, client, userId, 'POST', { deviceId: device, ...body }),
    onSuccess: (result, { action }) => {
      client.setQueryData(key, result)
      setDialog(null)
      if (action === 'finish') toast.success('Final score saved.')
      if (action === 'period') { setSelected(null); toast.success(`${periodTransition(result.period, result.format.periodCount, result.home.score, result.away.score).current} started. Team fouls reset.`) }
      if (action === 'claim') toast.success('You’re scoring this game now.')
      if (action === 'cancel') { setSelected(null); toast.success('Game cancelled. It’s scheduled again.') }
    },
    onError: (error) => toast.error(error.message),
  })
  async function confirmRecovery() {
    setDialog(null)
    const fresh = await live.refetch()
    if (!fresh.isSuccess || !recoverLegacy()) toast.error('Couldn’t recover changes. Check scoring access and device storage, then try again.')
  }
  function enqueue(item: OutboxItem) { setOutbox((current) => [...current, item]) }
  function requestTimeout(details: { action: 'requestTimeout'; seasonTeamId: string } | { action: 'withdrawTimeout'; timeoutId: string }) {
    if (!isScorer || !view?.timing || !view.scorer?.claimId) return
    if (details.action === 'withdrawTimeout') {
      requested.current = null
      lastTap.current = null
    } else toast.dismiss('timeout-cancelled')
    enqueue({ type: 'timeoutRequest', command: {
      ...details, deviceId: device, commandId: crypto.randomUUID(), scorerClaimId: view.scorer.claimId,
      period: view.period, epoch: view.timing.epoch, revision: view.timing.revision, at: clockTime(view),
    } })
  }
  function record(kind: PlayKind, points?: number, teamId?: string) {
    if (!view || !isScorer) return
    const team = teamId ?? selected?.teamId
    if (!team) return
    // A fouled-out player gets no more plays; the pad is disabled, and this guards against a stale tap.
    const player = kind === 'timeout' ? undefined : [...view.home.players, ...view.away.players].find((item) => item.rosterId === selected?.rosterId)
    if (kind !== 'timeout' && (!player || fouledOut(player))) return
    const tap = playTap({ kind, points, rosterId: player?.rosterId, seasonTeamId: team, period: view.period })
    if (isRepeatTap(lastTap.current, tap)) return
    lastTap.current = tap
    if (kind === 'timeout' && view.timing) {
      if (view.linkedTimeout?.status === 'pending' || clock?.active) return
      if (!solo) return requestTimeout({ action: 'requestTimeout', seasonTeamId: team })
      const charged = timeoutControl.current?.charge(team)
      if (charged) setFreshPlayId(charged)
      else toast.error('Check clock control on this tab before charging a timeout.')
      return
    }
    const id = crypto.randomUUID()
    setFreshPlayId(id)
    enqueue({ type: 'play', play: { id, kind, ...(points ? { points } : {}), seasonTeamId: team, ...(kind !== 'timeout' && selected ? { rosterId: selected.rosterId } : {}), period: view.period, clockMs: playTime(view,userId,device), recordedAt: new Date().toISOString() } })
    if (!keepSelected && kind !== 'timeout') setSelected(null)
  }
  function undo(play: LivePlay) {
    lastTap.current = null
    const index = outbox.findIndex((item) => item.type === 'play' && item.play.id === play.id)
    if (index >= inFlight.current && index !== -1 && !saved?.plays.some((item) => item.id === play.id)) setOutbox((current) => undoQueuedPlay(current, play.id))
    else enqueue({ type: 'void', eventId: play.id, previous: play, sourceVersion: view?.version })
  }
  if (snapshot?.permissions?.score === false) redirect('/scorekeeping?access=changed')
  if (live.isError && !saved) return <main className="mx-auto w-full max-w-3xl p-6"><Alert variant="destructive"><AlertTitle>Couldn’t load this game</AlertTitle><AlertDescription><p>{live.error.message}</p><div className="mt-3 flex gap-2"><Button variant="outline" size="sm" onClick={() => void live.refetch()}>Try again</Button><Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/scorekeeping" />}>Back to games</Button></div></AlertDescription></Alert></main>
  if (!view || !saved) return <ConsoleSkeleton />

  const label = periodLabel(view.period, view.format.periodCount)
  const transition = periodTransition(view.period, view.format.periodCount, view.home.score, view.away.score)
  const busy = direct.isPending || outbox.length > 0 || !!clock?.unsynced || !online
  const isLive = view.status === 'live'
  const canRecord = isScorer && !direct.isPending
  const pendingTimeout = view.linkedTimeout?.status === 'pending' ? view.linkedTimeout.id : null
  const timeoutLabel = !view.timing ? 'Timeout' : clock?.active ? 'Timeout active' : !solo ? 'Request timeout' : clock?.timer ? 'Link timeout' : 'Start timeout'
  // The scorer can undo a start while nothing is recorded; discarding recorded plays is the owner's call.
  const recordedPlays = view.recordedPlays ?? 0
  const canCancel = isLive && (view.role === 'owner' || (isScorer && recordedPlays === 0))
  const reviewBlocked = !isScorer ? 'Scoring moved to another device. Close this review and take over to continue.'
    : reviewedPeriod !== view.period ? 'The period changed. Close this review and check the current scoreboard.'
    : !online ? 'Reconnect before ending the period.'
    : pendingTimeout ? 'Confirm or withdraw the timeout request before continuing.'
    : clock?.unsynced ? 'Wait for the clock to sync.' : clock?.timer ? 'End the timeout before continuing.'
    : outbox.length ? `Saving ${outbox.length} changes. Wait for all statistics to sync.`
    : live.isError ? 'Refresh the game before continuing.' : null
  function confirmPeriod(){
    if(!view || busy || reviewBlocked) return
    const timing=view.timing
    // The period being ended: if an earlier attempt saved but its response was lost, the API treats this as done.
    const played = transition.action === 'finish' ? { played: tickedPlayers(view, ticks) } : {}
    if(!timing) return direct.mutate({action:transition.action,body:{period:view.period,...played}})
    if(readCommands(clockKey(userId,gameId,device)).length) return toast.error('Sync the clock before continuing.')
    const remaining=reading(timing,clockTime(view))
    if(remaining.timeout || (remaining.game && timing.game.since!==null)) return toast.error('Pause the clock and end the timeout first.')
    if(remaining.game && !window.confirm('Time remains on the clock. End this period early?'))return
    direct.mutate({action:transition.action,body:{period:view.period,revision:timing.revision,early:remaining.game>0,...played}})
  }
  function openReview() { setReviewedPeriod(view!.period); setDialog(transition.action) }


  const context = [view.leagueName, view.divisionName, view.venueName].filter(Boolean).join(' · ')
  return <main className={styles.desk}>
    <header className="border-b bg-card">
      <div className="mx-auto flex min-h-16 max-w-[88rem] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:px-6 lg:px-8">
        <nav aria-label="Scorekeeping navigation" className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
          <ShotclockLogo /><ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
          <Link href="/scorekeeping" className="inline-flex min-h-11 items-center text-sm font-medium text-muted-foreground hover:text-foreground">Games</Link>
          <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
        </nav>
        <div className="min-w-0 flex-[1_1_8rem]">
          <h1 className="text-base leading-tight font-semibold tracking-tight break-words">{view.home.name} vs {view.away.name}</h1>
          <p className="hidden text-sm text-muted-foreground md:block">{context}</p>
        </div>
        <LiveConnectionStatus online={online} pending={outbox.length + (clock?.unsynced ?? 0)} failed={live.isError || !!syncProblem}
          receivedAt={saved.receipt?.receivedAt} />
        {isLive && view.timingAvailable && view.permissions?.displays !== false && <VenueDisplays gameId={gameId}/>}
        {isLive && <Button variant="outline" className="min-h-11 px-3" onClick={() => setBoxOpen(true)}><ListOrderedIcon aria-hidden="true" data-icon="inline-start" />Box score</Button>}
        <ConsoleHelp guide="scorekeeping" footer={<ReportProblem userId={userId} />} />
        {canCancel && <Button variant="ghost" className="min-h-11 px-3 text-muted-foreground" disabled={busy || live.isError} onClick={() => setDialog('cancel')}>Cancel game</Button>}
      </div>
    </header>
    <div className="mx-auto flex w-full max-w-[88rem] flex-col gap-4 px-3 py-4 sm:px-6 lg:gap-5 lg:px-8 lg:py-5">
    {isLive && view.timing && <ClockPanel game={view} user={userId} device={device} compact
      timeoutControl={timeoutControl} onTimeoutPreview={setPreview}
      onWithdraw={pendingTimeout && canRecord ? () => requestTimeout({ action: 'withdrawTimeout', timeoutId: pendingTimeout }) : undefined} />}
    {syncProblem && online && <p role="alert" className="text-sm text-warning-ink">{syncProblem}</p>}
    {rejected.length > 0 && <Alert variant="destructive">
      <AlertTitle>{rejected.length === 1 ? 'This play wasn’t saved' : `These ${rejected.length} plays weren’t saved`}</AlertTitle>
      <AlertDescription>
        <p>The other plays were saved. Record these again if they still apply.</p>
        <ul className="mt-2 grid gap-1">{rejected.map(({ play, error }) => {
          const team = [view.home, view.away].find((side) => side.seasonTeamId === play.seasonTeamId)
          const player = team?.players.find((item) => item.rosterId === play.rosterId)?.name ?? null
          return <li key={play.id}><span className="font-medium text-foreground">{describePlay({ kind: play.kind, points: play.points ?? null, player })}</span>
            {' · '}{team?.name ?? 'Unknown team'} · {periodLabel(play.period, view.format.periodCount)}: {error}</li>
        })}</ul>
        <Button size="sm" variant="outline" className="mt-3" onClick={dismissRejected}>Dismiss</Button>
      </AlertDescription>
    </Alert>}

    {isScorer && legacyCount > 0 && <Alert>
      <AlertTitle>Unassigned changes on this tablet</AlertTitle>
      <AlertDescription>
        <p>{legacyCount} unsent {legacyCount === 1 ? 'change was' : 'changes were'} saved before accounts were tracked. Only recover changes you recorded.</p>
        <Button size="sm" variant="outline" disabled={!online || !live.isSuccess || direct.isPending || !!outbox.length} onClick={() => setDialog('recover')}>Recover changes</Button>
      </AlertDescription>
    </Alert>}

    {view.status === 'scheduled' && <GameSetup view={view} pending={direct.isPending} onStart={(format) => direct.mutate({ action: 'start', body: format })} />}

    {view.status === 'live' && !isScorer && <Alert><ClipboardListIcon /><AlertTitle>{view.scorer ? `${view.scorer.name ?? 'Someone'} is assigned to score this game` : 'No device is scoring this game'}</AlertTitle><AlertDescription><p>Take over to record plays here. The previous scorer will lose control.{outbox.length ? ` ${outbox.length} unsaved ${outbox.length === 1 ? 'change' : 'changes'} on this device will be sent after you take over.` : ''}</p><div className="mt-3 flex flex-wrap gap-2"><Button size="sm" onClick={() => setDialog('claim')}>Take over scoring</Button>{outbox.length > 0 && <Button size="sm" variant="ghost" onClick={() => setOutbox([])}>Discard unsaved changes</Button>}</div></AlertDescription></Alert>}

    {isLive && compact && <div className="fixed inset-x-0 top-0 z-30 border-b bg-card px-3 py-1.5 text-card-foreground shadow-sm sm:px-6 lg:px-8" aria-label="Compact scoreboard">
      <div className="mx-auto flex max-w-[88rem] flex-wrap items-center gap-x-3 gap-y-1 sm:gap-x-4">
        <p className="flex min-w-0 items-center gap-2 font-semibold tabular-nums">
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-(--home)" /><span className="truncate">{view.home.name}</span><span className="text-xl">{view.home.score}</span>
          <span className="text-muted-foreground">–</span>
          <span className="text-xl">{view.away.score}</span><span className="truncate">{view.away.name}</span><span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-(--away)" />
        </p>
        <p className="text-sm text-muted-foreground">{label}</p>
        {isScorer && <Button variant="outline" className="min-h-11" disabled={busy || live.isError} onClick={openReview}>{transition.button}</Button>}
        <Button variant="outline" className="hidden min-h-11 sm:inline-flex lg:ml-auto" onClick={() => setBoxOpen(true)}>Box score</Button>
      </div>
    </div>}
    {isLive && <>
      <section ref={scoreboardRef} aria-label="Scoreboard" className="flex flex-col gap-4">
        <GameFlowBoard view={view}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/20 px-4 py-3 sm:px-6">
          <div><p className="text-xs font-medium text-muted-foreground">Current period</p><p className="text-lg font-semibold">{transition.current}</p></div>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-xs text-muted-foreground">{busy ? !online ? 'Offline · sync before continuing' : 'Saving changes…' : `Up next: ${transition.next}`}</p>
            {isScorer && <Button className="min-h-11" disabled={busy || live.isError} onClick={openReview}>{transition.button}<ChevronRightIcon data-icon="inline-end" /></Button>}
          </div>
        </div>
        </GameFlowBoard>
      </section>
      {isScorer && <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <h2 className="text-sm font-semibold">Player statistics</h2>
        <label htmlFor="keep-player" className="flex min-h-12 cursor-pointer items-center gap-3 text-sm"><Switch id="keep-player" checked={keepSelected} onCheckedChange={setKeepSelected} />Keep selection</label>
      </div>}
      <ScoringWorkspace view={view} selected={dialog ? null : selected} disabled={!canRecord} readOnly={!isScorer} canUndo={canRecord} freshPlayId={freshPlayId} onSelect={setSelected} onPlay={record} onUndo={undo}
        timeoutLabel={timeoutLabel} timeoutDisabled={!!pendingTimeout || !!clock?.active || (!!view.timing && !view.scorer?.claimId)}
        onTimeout={isScorer ? (teamId) => record('timeout', undefined, teamId) : undefined} />
      <Collapsible open={historyOpen} onOpenChange={setHistoryOpen} className="rounded-xl border bg-card">
        <CollapsibleTrigger render={<Button variant="ghost" className="group/history min-h-12 w-full justify-between rounded-xl px-4 text-base font-medium" />}>
          Play history<ChevronDownIcon data-icon="inline-end" className="transition-transform group-data-[panel-open]/history:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent className="grid gap-4 border-t p-4">
          <PlayHistory view={view} enabled={historyOpen} canEdit={canRecord && outbox.length === 0} onCorrect={enqueue} onUndo={undo} />
        </CollapsibleContent>
      </Collapsible>
    </>}
    {view.status === 'completed' && <>
      <FinalBoxScore view={view} />
      {view.live && !view.forfeit && <Collapsible open={historyOpen} onOpenChange={setHistoryOpen} className="rounded-xl border bg-card">
        <CollapsibleTrigger render={<Button variant="ghost" className="min-h-12 w-full justify-between px-4" />}>Play and correction history<ChevronDownIcon data-icon="inline-end" /></CollapsibleTrigger>
        <CollapsibleContent className="border-t p-4"><PlayHistory view={view} enabled={historyOpen} canEdit={false} onCorrect={enqueue} onUndo={undo} /></CollapsibleContent>
      </Collapsible>}
    </>}
    </div>

    <LiveBoxScore view={view} open={boxOpen && view.status === 'live'} onOpenChange={setBoxOpen} />
    <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open && !direct.isPending) setDialog(null) }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {(dialog === 'period' || dialog === 'finish') && <PeriodReview view={view} pending={direct.isPending} blocked={reviewBlocked}
          ticks={ticks} onTick={(changes) => setTicks((current) => ({ ...current, ...changes }))}
          onCancel={() => setDialog(null)} onConfirm={confirmPeriod} />}
        {dialog === 'recover' && <Confirm title="Recover these changes as yours?" body="The original account is unknown. Confirm only if you recorded these changes. They will sync to this game under your account." action="Recover and sync" pending={live.isFetching} onConfirm={() => void confirmRecovery()} onCancel={() => setDialog(null)} />}
        {dialog === 'cancel' && <Confirm destructive title="Cancel this game?" dismiss="Keep game" action="Cancel game" pending={direct.isPending}
          body={recordedPlays
            ? `This permanently deletes ${recordedPlays} recorded ${recordedPlays === 1 ? 'play' : 'plays'} and the player statistics for this game. The game goes back to scheduled, so you can start it again, reschedule it or record a forfeit.`
            : 'Nothing is recorded yet. The game goes back to scheduled, the clocks stop and paired displays disconnect. You can start it again later.'}
          onConfirm={() => direct.mutate({ action: 'cancel', body: { plays: recordedPlays } })} onCancel={() => setDialog(null)} />}
        {dialog === 'claim' && <Confirm title="Take over scoring?" body="Only your account on this device will be able to record plays. The previous scorer will lose control." action="Take over" pending={direct.isPending} onConfirm={() => direct.mutate({ action: 'claim', body: {} })} onCancel={() => setDialog(null)} />}
      </DialogContent>
    </Dialog>
    {/* The console renders outside the app shell, so it mounts its own toasts for saves and sync problems. */}
    <Toaster />
  </main>
}

function Confirm({ title, body, action, dismiss = 'Cancel', destructive, pending, onConfirm, onCancel }: { title: string; body: string; action: string; dismiss?: string; destructive?: boolean; pending: boolean; onConfirm: () => void; onCancel: () => void }) {
  return <>
    <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{body}</DialogDescription></DialogHeader>
    <DialogFooter><Button variant="outline" disabled={pending} onClick={onCancel}>{dismiss}</Button><Button variant={destructive ? 'destructive' : 'default'} disabled={pending} onClick={onConfirm}>{pending ? 'Saving…' : action}</Button></DialogFooter>
  </>
}

