'use client'

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRightIcon, PauseIcon, PencilIcon, PlayIcon } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from 'cn'
import { ClockForm } from '@/components/scorekeeper-console'
import { deskClock } from '@/components/scoring-workspace'
import { ShotClockControls } from '@/components/shot-clock-controls'
import { ShotclockLogo } from '@/components/shotclock-logo'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { Toaster } from '@/components/ui/sonner'
import { liveRequest } from '@/lib/live-request'
import { LiveConnectionStatus } from '@/components/live-connection-status'
import { ClockRecoveryNotice } from '@/components/clock-recovery-notice'
import { clockRemaining, clockServerOffset, clockServerTimestamp, deviceId, isClockItem, periodLabel, withPending, type OutboxItem } from '@/lib/live-scoring'
import { useHeartbeat, useLiveOutbox } from '@/lib/use-live-outbox'
import { bothClockStart, handleGameClockShortcut } from '@/lib/clock-controls'
import styles from './scorekeeper-console.module.css'

const noSubscription = () => () => {}

// The clock operator's screen on a two-person table: the game clock and shot clock, with the score for reference.
export function ClockOperator({ gameId }: { gameId: string }) {
  const hydrated = useSyncExternalStore(noSubscription, () => true, () => false)
  return hydrated ? <Operator gameId={gameId} /> : <OperatorSkeleton />
}

function OperatorSkeleton() {
  return <main role="status" aria-label="Loading the game" className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 sm:p-6"><Skeleton className="h-10 w-64" /><Skeleton className="h-24 w-full rounded-xl" /><Skeleton className="h-72 w-full rounded-xl" /></main>
}

function Operator({ gameId }: { gameId: string }) {
  const client = useQueryClient()
  const path = `games/${gameId}/live`
  const key = ['league', path]
  const [device] = useState(() => deviceId())
  const [now, setNow] = useState(() => Date.now())
  const [adjusting, setAdjusting] = useState(false)
  const live = useQuery({ queryKey: key, retry: false, refetchInterval: 1000, refetchOnMount: 'always', refetchOnReconnect: 'always', refetchOnWindowFocus: 'always',
    queryFn: () => liveRequest(path, client) })
  const saved = live.data
  const table = saved?.table
  const holder = saved?.status === 'live' && table?.mode === 'split' && table.clockOperator?.deviceId === device
  const { outbox, setOutbox, online, syncProblem, recovery, clearRecovery } = useLiveOutbox({ gameId, role: 'clock', device, client, enabled: holder, state: saved })
  useHeartbeat(gameId, client, device, holder && online)
  const view = saved ? withPending(saved, outbox) : null
  const serverOffset = clockServerOffset(saved?.clock ?? null, live.dataUpdatedAt)
  const lastClock = [...outbox].reverse().find((item) => item.type === 'clock')
  const clockReadAt = lastClock?.type === 'clock' ? Date.parse(lastClock.at) - serverOffset : live.dataUpdatedAt
  const remaining = view ? clockRemaining(view.clock, clockReadAt, now) : 0
  const running = !!view?.clock?.running && remaining > 0
  const clockRef = useRef({ running, remaining })
  const epochRef = useRef(table?.clockEpoch)
  const offsetRef = useRef(serverOffset)
  useEffect(() => { clockRef.current = { running, remaining }; epochRef.current = table?.clockEpoch; offsetRef.current = serverOffset })

  function enqueue(item: OutboxItem) { setOutbox((current) => [...current, isClockItem(item) ? { ...item, epoch: item.epoch ?? epochRef.current } : item]) }
  function setClock(nextRunning: boolean, remainingMs = Math.round(clockRef.current.remaining)) {
    const at = clockServerTimestamp(offsetRef.current)
    enqueue({ type: 'clock', running: nextRunning, remainingMs, at })
    setNow(Date.parse(at) - offsetRef.current)
  }

  // The clock ticks locally and stops itself at zero. The scorer then ends the period.
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => {
      setNow(Date.now())
      if (holder && clockRef.current.running && clockRef.current.remaining <= 100) {
        clockRef.current = { running: false, remaining: 0 }
        setOutbox((current) => [...current, { type: 'clock', running: false, remainingMs: 0, at: clockServerTimestamp(offsetRef.current), epoch: epochRef.current }])
      }
    }, 100)
    return () => window.clearInterval(timer)
  }, [running, holder, setOutbox])

  // Space starts and pauses the game clock, unless a control or form field has focus.
  useEffect(() => {
    if (!holder || adjusting) return
    const onKey = (event: KeyboardEvent) => handleGameClockShortcut(event, () => {
      const current = clockRef.current
      if (!current.running && current.remaining <= 0) return
      clockRef.current = { ...current, running: !current.running }
      setOutbox((items) => [...items, { type: 'clock', running: !current.running, remainingMs: Math.round(current.remaining), at: clockServerTimestamp(offsetRef.current), epoch: epochRef.current }])
    })
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [holder, adjusting, setOutbox])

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
  const shotMs = shot ? clockRemaining(shot, Date.parse(shot.serverTime) - serverOffset, now) : 0
  function startBoth() {
    if (!holder) return
    const at = clockServerTimestamp(serverOffset)
    const commands = bothClockStart({ remainingMs: remaining, running }, shot && { ...shot, remainingMs: shotMs }, at, table?.clockEpoch)
    if (commands.length) {
      setOutbox((items) => [...items, ...commands])
      setNow(Date.parse(at) - serverOffset)
    }
  }
  function reconcileClocks(gameMs: number, possessionMs: number | null) {
    if (!holder || running) return
    const at = clockServerTimestamp(serverOffset)
    setOutbox((items) => [...items,
      { type: 'clock', running: false, remainingMs: gameMs, at, epoch: saved?.table?.clockEpoch },
      ...(shot && possessionMs !== null ? [{ type: 'shot-clock' as const, commandId: crypto.randomUUID(), running: false, remainingMs: possessionMs, visible: shot.visible, at, epoch: saved?.table?.clockEpoch }] : []),
    ])
  }
  const periodOver = !running && remaining <= 0
  const max = (view.period > view.format.periodCount ? view.format.overtimeMinutes : view.format.periodMinutes) * 60000
  const status = <LiveConnectionStatus online={online} pending={outbox.length} failed={live.isError || !!syncProblem}
    receivedAt={saved.timing?.receivedAt} runningLocally={holder && running} />

  return <Frame title={title} status={status}>
    <Card className="flex-row flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-xl px-5 py-4 shadow-xs ring-0 border">
      <p className="flex min-w-0 items-center gap-3 text-lg font-semibold tabular-nums">
        <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-(--home)" /><span className="truncate">{view.home.name}</span><span className="text-2xl">{view.home.score}</span>
        <span className="text-muted-foreground">–</span>
        <span className="text-2xl">{view.away.score}</span><span className="truncate">{view.away.name}</span><span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-(--away)" />
      </p>
      <p className="text-sm text-muted-foreground">Scorer · <span className="font-medium text-foreground">{view.scorer?.name ?? 'Nobody yet'}</span>{view.scorer && <> · {table.scorerConnected ? 'Connected' : 'Not responding'}</>}</p>
    </Card>

    {recovery && <ClockRecoveryNotice recovery={recovery} gameMs={remaining} shotMs={shot ? shotMs : null} running={running} canAdjust={holder}
      online={online} failed={live.isError || !!syncProblem} receivedAt={saved.timing?.receivedAt}
      pending={outbox.length > 0} max={(view.period > view.format.periodCount ? view.format.overtimeMinutes : view.format.periodMinutes) * 60000}
      onPause={() => setClock(false)} onApply={reconcileClocks} onConfirm={clearRecovery} />}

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

    <Card className="items-center gap-5 rounded-xl border px-5 py-8 text-center shadow-xs ring-0 sm:py-10">
      <p className="text-sm font-medium text-muted-foreground">Game clock · {periodLabel(view.period, view.format.periodCount)}</p>
      <strong aria-live="off" className={cn('text-7xl leading-none font-bold tracking-tight tabular-nums sm:text-8xl', periodOver && 'text-destructive')}>{deskClock(remaining)}</strong>
      <p role="status" className="min-h-5 text-sm text-muted-foreground">{periodOver ? 'Period over, waiting for the scorer' : running ? 'Running' : 'Stopped'}</p>
      {holder && <div className="flex w-full max-w-md flex-col gap-2 sm:flex-row">
        <Button size="lg" data-clock-action="large" className="min-h-16 flex-1 text-lg font-semibold" disabled={periodOver} onClick={() => setClock(!running)}>
          {running ? <PauseIcon data-icon="inline-start" /> : <PlayIcon data-icon="inline-start" />}{running ? 'Pause game clock' : 'Start game clock'}
        </Button>
        <Button size="lg" data-clock-action="large" variant="outline" className="min-h-16 sm:px-6" disabled={running} onClick={() => setAdjusting(true)}><PencilIcon data-icon="inline-start" />Adjust</Button>
      </div>}
      {holder && <p className="hidden text-xs text-muted-foreground md:block">Press Space to start or pause the game clock.</p>}
      {holder && shot && <div className="flex w-full max-w-md flex-col gap-2">
        <Button variant="outline" data-clock-action="large" disabled={running || periodOver || shot.running || shotMs <= 0} onClick={startBoth}>Start both clocks</Button>
        <p className="text-xs text-muted-foreground">Starts both from their current times. Pause game clock stops both.</p>
      </div>}
    </Card>

    {shot && <ShotClockControls remainingMs={shotMs} running={shot.running} gameRunning={running} visible={shot.visible} fullSeconds={shot.fullSeconds} shortSeconds={shot.shortSeconds}
      disabled={!holder} onChange={(change) => enqueue({ type: 'shot-clock', commandId: crypto.randomUUID(), ...change, at: clockServerTimestamp(serverOffset) })} />}

    <Dialog open={adjusting} onOpenChange={setAdjusting}>
      <DialogContent className="sm:max-w-md">
        {adjusting && <ClockForm remaining={remaining} max={max} onSave={(ms) => { setClock(false, ms); setAdjusting(false) }} onCancel={() => setAdjusting(false)} />}
      </DialogContent>
    </Dialog>
  </Frame>
}

function Frame({ title = 'Clocks', status, children }: { title?: string; status?: ReactNode; children: ReactNode }) {
  return <main className={styles.desk}>
    <header className="border-b bg-card">
      <div className="mx-auto flex min-h-16 max-w-3xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
        <nav aria-label="Scorekeeping navigation" className="flex w-full items-center gap-2.5 sm:w-auto">
          <ShotclockLogo /><ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
          <Link href="/scorekeeping" className="inline-flex min-h-11 items-center text-sm font-medium text-muted-foreground hover:text-foreground">Games</Link>
          <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
        </nav>
        <div className="min-w-0 flex-1">
          <h1 className="text-base leading-tight font-semibold tracking-tight break-words">{title}</h1>
          <p className="text-sm text-muted-foreground">Clock operator</p>
        </div>
        {status}
      </div>
    </header>
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-3 py-4 sm:px-6 sm:py-6">{children}</div>
    <Toaster />
  </main>
}
