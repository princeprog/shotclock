'use client'

import { useEffect, useId, useState, type FormEvent } from 'react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { parseClockSeconds, parseGameClock } from '@/lib/clock-controls'
import { connectionStatus } from '@/lib/live-timing'
import { formatClock } from '@/lib/live-scoring'
import type { ClockRecovery } from '@/lib/clock-recovery'
import { HistoryIcon } from 'lucide-react'

export function ClockRecoveryNotice({ recovery, gameMs, shotMs, running, canAdjust, online, failed, receivedAt, pending, max, onPause, onApply, onConfirm, compact = false, triggerOnly = false }: {
  recovery?: ClockRecovery | null; gameMs: number; shotMs: number | null; running: boolean; canAdjust: boolean;
  online: boolean; failed: boolean; receivedAt?: number; pending: boolean; max: number; onPause: () => void;
  onApply: (gameMs: number, shotMs: number | null) => void; onConfirm: () => void
  compact?: boolean
  triggerOnly?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const confirmed = connectionStatus({ online, failed, receivedAt, pending: pending ? 1 : 0, now }).confirmed
  return <>
    {recovery && !triggerOnly ? compact ? <Alert className="flex flex-wrap items-center justify-between gap-2 py-2">
      <AlertTitle>Check the clocks against the venue clock</AlertTitle>
      <Button variant="outline" className="min-h-11" onClick={() => setOpen(true)}>Review clocks</Button>
    </Alert> : <Alert>
      <AlertTitle>Check the clocks</AlertTitle>
      <AlertDescription><p>{recovery.message}</p><Button variant="outline" className="mt-2 min-h-11" onClick={() => setOpen(true)}>Review clocks</Button></AlertDescription>
    </Alert> : <Button variant="ghost" size={compact ? 'xl' : 'default'} className="min-h-11" onClick={() => setOpen(true)}><HistoryIcon data-icon="inline-start" />Review clocks</Button>}
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader><DialogTitle>Review clocks</DialogTitle><DialogDescription>Compare these readings with the venue clock. Only the current clock operator can apply corrections.</DialogDescription></DialogHeader>
        {compact && recovery && <Alert><AlertTitle>Why a review is needed</AlertTitle><AlertDescription>{recovery.message}</AlertDescription></Alert>}
        <dl className="grid grid-cols-2 gap-3 rounded-lg bg-muted p-3 tabular-nums">
          <div><dt className="text-sm text-muted-foreground">Game clock</dt><dd className="text-2xl font-semibold">{formatClock(gameMs)}</dd></div>
          {shotMs !== null && <div><dt className="text-sm text-muted-foreground">Shot clock</dt><dd className="text-2xl font-semibold">{(Math.max(0, shotMs) / 1000).toFixed(1)}s</dd></div>}
        </dl>
        {canAdjust && (running
          ? <Button variant="outline" className="min-h-11" onClick={onPause}>Pause clocks to adjust</Button>
          : <CorrectionForm gameMs={gameMs} shotMs={shotMs} max={max} pending={pending} onApply={onApply} />)}
        {!canAdjust && <p className="text-sm text-muted-foreground">Ask the current clock operator to correct any difference.</p>}
        <Button className="min-h-11" disabled={!confirmed || pending} onClick={() => { if (connectionStatus({ online, failed, receivedAt, pending: pending ? 1 : 0, now: performance.now() }).confirmed) { onConfirm(); setOpen(false) } }}>Clocks match venue</Button>
        {(!confirmed || pending) && <p role="status" className="text-sm text-muted-foreground">Wait for a fresh server confirmation and all queued changes to save before confirming.</p>}
      </DialogContent>
    </Dialog>
  </>
}

function CorrectionForm({ gameMs, shotMs, max, pending, onApply }: {
  gameMs: number; shotMs: number | null; max: number; pending: boolean; onApply: (gameMs: number, shotMs: number | null) => void
}) {
  const id = useId()
  const [minutes, setMinutes] = useState(String(Math.floor(gameMs / 60000)))
  const [seconds, setSeconds] = useState((Math.floor((gameMs % 60000) / 100) / 10).toFixed(1))
  const [shot, setShot] = useState((Math.floor((shotMs ?? 0) / 100) / 10).toFixed(1))
  const game = parseGameClock(minutes, seconds, max)
  const possession = shotMs === null ? null : parseClockSeconds(shot, 120000)
  const invalid = game === null || (shotMs !== null && possession === null)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!pending && !invalid) onApply(game!, possession)
  }
  return <form onSubmit={submit} className="space-y-3">
    <div className="grid grid-cols-2 gap-3">
      <div className="space-y-2"><Label htmlFor={`${id}-minutes`}>Game minutes</Label><Input id={`${id}-minutes`} type="number" inputMode="numeric" min={0} max={Math.floor(max / 60000)} step={1} required value={minutes} onChange={(e) => setMinutes(e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor={`${id}-seconds`}>Game seconds</Label><Input id={`${id}-seconds`} type="number" inputMode="decimal" min={0} max={59.9} step={0.1} required value={seconds} onChange={(e) => setSeconds(e.target.value)} /></div>
      {shotMs !== null && <div className="space-y-2"><Label htmlFor={`${id}-shot`}>Shot seconds</Label><Input id={`${id}-shot`} type="number" inputMode="decimal" min={0} max={120} step={0.1} required value={shot} onChange={(e) => setShot(e.target.value)} /></div>}
    </div>
    {invalid && <p role="alert" className="text-sm text-destructive">Enter a valid game time up to {formatClock(max)} and shot time from 0–120 seconds, in tenths.</p>}
    <Button type="submit" variant="outline" className="min-h-11" disabled={pending || invalid}>Apply correction</Button>
  </form>
}
