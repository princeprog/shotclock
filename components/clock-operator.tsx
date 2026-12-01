'use client'

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRightIcon, PauseIcon, PencilIcon, PlayIcon } from 'lucide-react'
import { toast } from 'sonner'
import { ClockForm } from '@/components/scorekeeper-console'
import { deskClock } from '@/components/scoring-workspace'
import { ShotClockControls } from '@/components/shot-clock-controls'
import clockStyles from './clock-operator.module.css'
import { ShotclockLogo } from '@/components/shotclock-logo'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { Toaster } from '@/components/ui/sonner'
import { liveRequest } from '@/lib/live-request'
import { LiveConnectionStatus } from '@/components/live-connection-status'
import { ClockRecoveryNotice } from '@/components/clock-recovery-notice'
import { clockRemaining, deviceId, periodLabel, withPending } from '@/lib/live-scoring'
import { useLiveTime } from '@/lib/use-live-time'
import { useClockActions } from '@/lib/use-clock-actions'
import { useHeartbeat, useLiveOutbox } from '@/lib/use-live-outbox'
import { handleGameClockShortcut } from '@/lib/clock-controls'
import styles from './scorekeeper-console.module.css'

const noSubscription = () => () => {}

// The clock operator's screen on a two-person table: the game clock and shot clock, with the score for reference.
export function ClockOperator({ gameId }: { gameId: string }) {
  const hydrated = useSyncExternalStore(noSubscription, () => true, () => false)
  return hydrated ? <Operator gameId={gameId} /> : <OperatorSkeleton />
}

function OperatorSkeleton() {
  return <main role="status" aria-label="Loading the game" className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 sm:p-6"><Skeleton className="h-10 w-64" /><Skeleton className="h-24 w-full rounded-xl" /><Skeleton className="h-72 w-full rounded-xl" /></main>
}

function Operator({ gameId }: { gameId: string }) {
  const client = useQueryClient()
  const path = `games/${gameId}/live`
  const key = ['league', path]
  const [device] = useState(() => deviceId())
  const [adjusting, setAdjusting] = useState(false)
  const live = useQuery({ queryKey: key, retry: false, refetchInterval: 1000, refetchOnMount: 'always', refetchOnReconnect: 'always', refetchOnWindowFocus: 'always',
    queryFn: () => liveRequest(path, client) })
  const saved = live.data
  const table = saved?.table
  const holder = saved?.status === 'live' && table?.mode === 'split' && table.clockOperator?.deviceId === device
  const { outbox, setOutbox, online, syncProblem, recovery, clearRecovery, reportRecovery } = useLiveOutbox({ gameId, role: 'clock', device, client, enabled: holder, state: saved })
  useHeartbeat(gameId, client, device, holder && online)
  const view = saved ? withPending(saved, outbox) : null
  const sourceRef = useRef({ view, holder })
  useEffect(() => { sourceRef.current = { view, holder } })
  const time = useLiveTime(saved, () => {
    if (saved?.status === 'live') reportRecovery('This device resumed or its time changed. Clock estimates may be out of date. Wait for a fresh server reading, then compare both clocks with the venue clock.')
    void live.refetch()
  }, (serverNow) => {
    const source = sourceRef.current
    const clock = source.view?.clock
    if (!source.holder || !clock?.running || clockRemaining(clock, Date.parse(clock.serverTime), serverNow) > 0) return
    sourceRef.current = { ...source, view: { ...source.view!, clock: { ...clock, running: false } } }
    setOutbox((items) => [...items, { type: 'clock', running: false, remainingMs: 0,
      at: new Date(Date.parse(clock.serverTime) + clock.remainingMs).toISOString(), epoch: source.view?.table?.clockEpoch }])
  }, !!view?.clock?.running || !!view?.shotClock?.running)
  const remaining = view?.clock ? clockRemaining(view.clock, Date.parse(view.clock.serverTime), time.now) : 0
  const running = !!view?.clock?.running && remaining > 0
  const act = useClockActions(saved, device, setOutbox, time.timestamp)

  // Space starts and pauses the game clock, unless a control or form field has focus.
  useEffect(() => {
    if (!holder || adjusting) return
    const onKey = (event: KeyboardEvent) => handleGameClockShortcut(event, () => act({ type: 'game-toggle' }))
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [holder, adjusting, act])

  const claim = useMutation({
    mutationFn: () => liveRequest(`${path}/clock/claim`, client, 'POST', { deviceId: device }),
    onSuccess: (result) => { client.setQueryData(key, result); toast.success('You’re running the clocks now.') },
    onError: (error) => toast.error(error.message),
  })

  if (live.isError && !saved) return <Frame><Alert variant="destructive"><AlertTitle>Couldn’t load this game</AlertTitle><AlertDescription><p>{live.error.message}</p><Button variant="outline" size="sm" className="mt-3" onClick={() => void live.refetch()}>Try again</Button></AlertDescription></Alert></Frame>
  if (!view || !saved) return <OperatorSkeleton />

  const title = `${view.home.name} vs ${view.away.name}`
  const back = <Button variant="outline" className="mt-3" nativeButton={false} render={<Link href={`/scorekeeping/games/${gameId}`} />}>Open the scoring console</Button>
  if (view.status !== 'live') return <Frame title={title}><Alert><AlertTitle>{view.status === 'completed' ? 'This game is over' : 'This game hasn’t started'}</AlertTitle>
    <AlertDescription><p>{view.status === 'completed' ? 'The final score is saved.' : 'The scorer starts the game. Open this screen again once it’s live.'}</p>{back}</AlertDescription></Alert></Frame>
  if (table?.mode !== 'split') return <Frame title={title}><Alert><AlertTitle>The scorer runs the clocks for this game</AlertTitle>
    <AlertDescription><p>This screen is for a two-person table. The scorer can switch to it under Play history and settings with Use a clock operator.</p>{back}</AlertDescription></Alert></Frame>

  const shot = view.shotClock
  const shotMs = shot ? clockRemaining(shot, Date.parse(shot.serverTime), time.now) : 0
  const shotNeedsReset = !!shot && shotMs <= 0
  function reconcileClocks(gameMs: number, possessionMs: number | null) {
    if (!holder || running) return
    const at = time.timestamp()
    setOutbox((items) => [...items,
      { type: 'clock', running: false, remainingMs: gameMs, at, epoch: saved?.table?.clockEpoch },
      ...(shot && possessionMs !== null ? [{ type: 'shot-clock' as const, commandId: crypto.randomUUID(), running: false, remainingMs: possessionMs, visible: shot.visible, at, epoch: saved?.table?.clockEpoch }] : []),
    ])
  }
  const periodOver = !running && remaining <= 0
  const max = (view.period > view.format.periodCount ? view.format.overtimeMinutes : view.format.periodMinutes) * 60000
  const status = <LiveConnectionStatus online={online} pending={outbox.length} failed={live.isError || !!syncProblem || time.awaitingResume}
    receivedAt={saved.timing?.receivedAt} runningLocally={holder && running} />

  const review = <ClockRecoveryNotice recovery={recovery} gameMs={remaining} shotMs={shot ? shotMs : null} running={running} canAdjust={holder}
    online={online} failed={live.isError || !!syncProblem || time.awaitingResume} receivedAt={saved.timing?.receivedAt}
    pending={outbox.length > 0} max={max} onPause={() => act({ type: 'game-pause' })} onApply={reconcileClocks} onConfirm={clearRecovery} />
  const gameDisplay = <section aria-label="Game clock controls" className={clockStyles.game}>
    <h2>Game clock</h2>
    <strong aria-live="off" className={`${clockStyles.gameReading} ${periodOver ? 'text-destructive' : ''}`}>{deskClock(remaining)}</strong>
    <p role="status">{periodOver ? 'Period over · Waiting for scorer' : running ? 'Running' : 'Paused'}</p>
    {holder && <Button variant="ghost" className="min-h-11" disabled={running} onClick={() => setAdjusting(true)}><PencilIcon data-icon="inline-start" />Adjust time</Button>}
  </section>
  const sharedControls = <>
    {holder && <div className={clockStyles.controlBar}>
      <Button size="lg" data-clock-action="large" className={clockStyles.primary} disabled={periodOver || (!running && shotNeedsReset)} onClick={() => act({ type: running ? 'game-pause' : 'game-start' })}>
        {running ? <PauseIcon data-icon="inline-start" /> : <PlayIcon data-icon="inline-start" />}{running ? (shot ? 'Pause both clocks' : 'Pause game clock') : (shot ? 'Start both clocks' : 'Start game clock')}
      </Button>
      {shot && <Button variant="outline" data-clock-action="large" disabled={running || periodOver} onClick={() => act({ type: 'game-only' })}>Game clock only</Button>}
      <span className={clockStyles.shortcut}><kbd>Space</kbd> Start / pause</span>
    </div>}
    {holder && shot && <p className={clockStyles.hint}>{shotNeedsReset ? 'Reset the shot clock to start both, or choose Game clock only.' : 'Pausing the game clock stops both clocks.'}</p>}
  </>

  return <Frame title={title} status={status}>
    <div className={clockStyles.scoreboard} aria-label="Game score">
      <div className={clockStyles.team}><span>{view.home.name}</span><strong>{view.home.score}</strong></div>
      <span className={clockStyles.period}>{periodLabel(view.period, view.format.periodCount)}</span>
      <div className={`${clockStyles.team} ${clockStyles.away}`}><strong>{view.away.score}</strong><span>{view.away.name}</span></div>
    </div>
    {recovery && review}

    {syncProblem && online && <p role="alert" className="text-sm text-amber-700 dark:text-amber-300">{syncProblem}</p>}

    {!holder && <Alert>
      <AlertTitle>{table.clockOperator ? `${table.clockOperator.name ?? 'Another device'} is running the clocks` : 'Nobody is running the clocks yet'}</AlertTitle>
      <AlertDescription>
        {view.scorer?.deviceId === device
          ? <><p>This browser is scoring the game, so it can’t run the clocks too. Open the clock link on a second device, or in a private window or another browser. To run both from here, choose Take back the clocks in the scoring console.</p>
            <Button className="mt-3" variant="outline" nativeButton={false} render={<Link href={`/scorekeeping/games/${gameId}`} />}>Back to the scoring console</Button></>
          : <><p>Take over to start, stop and reset the clocks from this device.{table.clockOperator ? ' The other device stops controlling them right away.' : ''}</p>
            <Button className="mt-3" disabled={claim.isPending} onClick={() => claim.mutate()}>{claim.isPending ? 'Taking over…' : 'Take over the clocks'}</Button></>}
      </AlertDescription>
    </Alert>}

    {shot ? <ShotClockControls remainingMs={shotMs} running={shot.running} gameRunning={running} visible={shot.visible} fullSeconds={shot.fullSeconds} shortSeconds={shot.shortSeconds}
      disabled={!holder} onAction={act} renderLayout={({ seconds, status: shotStatus, resetButtons, toggleButton, settingsMenu, utilities }) => <>
        <div className={clockStyles.workspace}>
          {gameDisplay}
          <section aria-label="Shot clock controls" className={clockStyles.shot}>
            <div className={clockStyles.shotHeading}><h2>Shot clock</h2>{settingsMenu}</div>
            <strong aria-live="off" className={`${clockStyles.shotReading} ${shotNeedsReset ? 'text-destructive' : ''}`}>{seconds}</strong>
            <p role="status">{shotStatus}</p>
            <div className={clockStyles.resetButtons}>{resetButtons}</div>
            <div className={clockStyles.shotToggle}>{toggleButton}</div>
            {!shot.visible && <p className={clockStyles.hiddenHint}>Hidden on scoreboard · Timing active</p>}
          </section>
        </div>
        {sharedControls}
        <footer className={clockStyles.utilities}>{utilities}{!recovery && review}</footer>
      </>} /> : <>
        <div className={clockStyles.workspace}>{gameDisplay}</div>
        {sharedControls}
        {!recovery && <footer className={clockStyles.utilities}>{review}</footer>}
      </>}
    <p className={clockStyles.scorer}>Scorer · {view.scorer?.name ?? 'Nobody yet'}{view.scorer && <> · {table.scorerConnected ? 'Connected' : 'Not responding'}</>}</p>

    <Dialog open={adjusting} onOpenChange={setAdjusting}>
      <DialogContent className="sm:max-w-md">
        {adjusting && <ClockForm remaining={remaining} max={max} onSave={(ms) => { act({ type: 'game-set', remainingMs: ms }); setAdjusting(false) }} onCancel={() => setAdjusting(false)} />}
      </DialogContent>
    </Dialog>
  </Frame>
}

function Frame({ title = 'Clocks', status, children }: { title?: string; status?: ReactNode; children: ReactNode }) {
  return <main className={`${styles.desk} ${clockStyles.surface}`}>
    <header className={clockStyles.header}>
      <div className="mx-auto flex min-h-16 max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
        <nav aria-label="Scorekeeping navigation" className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
          <ShotclockLogo /><ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
          <Link href="/scorekeeping" className="inline-flex min-h-11 items-center text-sm font-medium text-muted-foreground hover:text-foreground">Games</Link>
          <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
        </nav>
        <div className="min-w-0 flex-1">
          <h1 className="text-base leading-tight font-semibold tracking-tight">Clock operator</h1>
          <p className="sr-only">{title}</p>
        </div>
        {status}
      </div>
    </header>
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-4 sm:px-6 sm:py-6">{children}</div>
    <Toaster />
  </main>
}
