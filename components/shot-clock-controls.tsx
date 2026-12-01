'use client'

import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { EyeIcon, EyeOffIcon, MoreHorizontalIcon, Volume2Icon, VolumeXIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { Label } from '@/components/ui/label'
import { ClockNudges } from '@/components/clock-nudges'
import { parseClockSeconds } from '@/lib/clock-controls'
import type { ShotClockAction } from '@/lib/clock-actions'

export type ShotClockControlProps = {
  inline?: boolean
  remainingMs: number
  running: boolean
  gameRunning: boolean
  visible: boolean
  fullSeconds: number
  shortSeconds: number
  disabled: boolean
  onAction: (action: ShotClockAction) => void
}

export function ShotClockControls({ inline = false, remainingMs, running, gameRunning, visible, fullSeconds, shortSeconds, disabled, onAction }: ShotClockControlProps) {
  const inputId = useId()
  const audioRef = useRef<AudioContext | null>(null)
  const previousRef = useRef({ remainingMs, running })
  const [soundEnabled, setSoundEnabled] = useState(false)
  const [soundError, setSoundError] = useState(false)
  const atZero = remainingMs <= 0
  const ticking = running && !atZero && gameRunning

  useEffect(() => {
    const previous = previousRef.current
    previousRef.current = { remainingMs, running }
    const audio = audioRef.current
    if (previous.running && previous.remainingMs > 0 && remainingMs <= 0 && soundEnabled && audio?.state === 'running') {
      try {
        const oscillator = audio.createOscillator()
        const gain = audio.createGain()
        oscillator.type = 'square'
        oscillator.frequency.value = 440
        gain.gain.setValueAtTime(0.12, audio.currentTime)
        gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.7)
        oscillator.connect(gain)
        gain.connect(audio.destination)
        oscillator.start()
        oscillator.stop(audio.currentTime + 0.7)
      } catch {
        // The zero display remains available if the browser cannot play audio.
      }
    }
  }, [remainingMs, running, soundEnabled])

  useEffect(() => () => {
    const audio = audioRef.current
    audioRef.current = null
    if (audio && audio.state !== 'closed') void audio.close().catch(() => {})
  }, [])

  async function toggleSound() {
    if (soundEnabled) {
      setSoundEnabled(false)
      setSoundError(false)
      return
    }
    try {
      const audio = audioRef.current ?? new AudioContext()
      audioRef.current = audio
      await audio.resume()
      if (audio.state !== 'running') throw new Error('Audio unavailable')
      setSoundEnabled(true)
      setSoundError(false)
    } catch {
      setSoundError(true)
    }
  }

  const seconds = Math.ceil(Math.max(0, remainingMs) / 1000)
  const visibilityButton = <Button type="button" variant="outline" disabled={disabled} aria-pressed={visible} onClick={() => onAction({ type: 'shot-visibility' })}>
    {visible ? <EyeIcon data-icon="inline-start" /> : <EyeOffIcon data-icon="inline-start" />}
    {visible ? 'Visible' : 'Hidden'}
  </Button>
  const settings = <>
    <ShotClockAdjustment key={ticking ? 'running' : remainingMs} inputId={inputId} remainingMs={remainingMs} disabled={disabled || ticking}
      onSave={(ms) => onAction({ type: 'shot-set', remainingMs: ms })} />
    {ticking && <p className="text-sm text-muted-foreground">Stop the shot clock to adjust it.</p>}

    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="ghost" size="sm" disabled={disabled} aria-pressed={soundEnabled} onClick={toggleSound}>
        {soundEnabled ? <Volume2Icon data-icon="inline-start" /> : <VolumeXIcon data-icon="inline-start" />}
        {soundEnabled ? 'Sound enabled' : 'Enable sound'}
      </Button>
      {soundError && <span role="alert" className="text-sm text-destructive">Sound unavailable. Watch the clock for zero.</span>}
    </div>
  </>
  const controls = <div className={inline ? 'grid grid-cols-3 gap-2 [&>button]:min-h-12 [&>button]:px-3' : 'grid grid-cols-3 gap-2 [&>button]:min-h-16 [&>button]:px-2 [&>button]:text-base sm:[&>button]:text-lg'}>
    <Button type="button" data-clock-action={inline ? 'compact' : 'large'} variant={inline ? 'outline' : 'default'} disabled={disabled || !gameRunning || atZero}
      aria-label={ticking ? 'Pause shot clock' : 'Start shot clock'} onClick={() => onAction({ type: 'shot-toggle' })}>
      {ticking ? 'Pause' : 'Start'}
    </Button>
    {([['Full', fullSeconds], ['Short', shortSeconds]] as const).map(([label, duration]) => <Button key={label} type="button" data-clock-action={inline ? 'compact' : 'large'} variant="outline" disabled={disabled}
      aria-label={`${label} reset shot clock to ${duration} seconds`}
      onClick={() => onAction({ type: 'shot-reset', preset: label === 'Full' ? 'full' : 'short' })}>Reset {duration}s</Button>)}
  </div>
  const status = atZero ? 'Shot clock at zero — reset for the next possession' : ticking ? 'Running' : gameRunning ? 'Shot clock paused · Game clock running' : 'Stopped · Starts with game clock'
  const settingsMenu = <Popover>
    <PopoverTrigger render={<Button variant="ghost" size="icon" className="min-h-11 min-w-11" aria-label="Shot clock settings" />}><MoreHorizontalIcon /></PopoverTrigger>
    <PopoverContent><PopoverTitle>Shot clock settings</PopoverTitle>{visibilityButton}{settings}</PopoverContent>
  </Popover>

  if (inline) return <section aria-label="Shot clock controls" className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
    <div>
      <div className="flex min-h-6 items-center gap-1 text-sm text-muted-foreground">Shot clock{!visible && ' · Hidden'}{settingsMenu}</div>
      <strong aria-live="off" className={`text-3xl leading-tight font-bold tracking-tight tabular-nums lg:text-4xl ${atZero ? 'text-destructive' : seconds <= 5 ? 'text-amber-700 dark:text-amber-400' : ''}`}>{seconds}</strong>
    </div>
    {controls}
    <span role="status" className="w-full text-xs text-muted-foreground">{status}</span>
  </section>

  return <section aria-label="Shot clock controls" className="flex flex-col gap-4 rounded-xl bg-card p-4 text-card-foreground ring-1 ring-foreground/10">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-sm font-medium text-muted-foreground">Shot clock</p>
        <p aria-live="off" className={`text-7xl leading-none font-bold tracking-tight tabular-nums sm:text-8xl ${atZero ? 'text-destructive' : seconds <= 5 ? 'text-amber-700 dark:text-amber-400' : ''}`}>{seconds}</p>
        <p role="status" className="text-sm text-muted-foreground">{status}</p>
      </div>
      {settingsMenu}
    </div>
    {controls}
    {!visible && <p className="text-sm text-muted-foreground">Hidden on the public scoreboard. Timing controls remain active.</p>}
  </section>
}

function ShotClockAdjustment({ inputId, remainingMs, disabled, onSave }: {
  inputId: string; remainingMs: number; disabled: boolean; onSave: (ms: number) => void
}) {
  const [value, setValue] = useState((Math.floor(remainingMs / 100) / 10).toFixed(1))
  const total = parseClockSeconds(value, 120000)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!disabled && total !== null) onSave(total)
  }
  return <form onSubmit={submit} className="flex flex-col gap-3">
    <div className="flex flex-wrap items-end gap-2">
      <div className="w-32 space-y-2">
        <Label htmlFor={inputId}>Adjust seconds</Label>
        <Input id={inputId} name="seconds" type="number" inputMode="decimal" min={0} max={120} step={0.1} required
          aria-invalid={total === null} value={value} onChange={(event) => setValue(event.target.value)} disabled={disabled} />
      </div>
      <Button type="submit" variant="outline" disabled={disabled || total === null}>Set time</Button>
    </div>
    <ClockNudges value={total} max={120000} disabled={disabled} onChange={(ms) => setValue((ms / 1000).toFixed(1))} />
    {total === null && <p role="alert" className="text-sm text-destructive">Enter 0–120 seconds, in tenths of a second.</p>}
  </form>
}
