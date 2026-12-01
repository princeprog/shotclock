'use client'

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { EyeIcon, EyeOffIcon, MonitorIcon, MonitorOffIcon, MoreHorizontalIcon, SettingsIcon, Volume2Icon, VolumeXIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { Label } from '@/components/ui/label'
import { ClockNudges } from '@/components/clock-nudges'
import { parseClockSeconds } from '@/lib/clock-controls'
import type { ShotClockAction } from '@/lib/clock-actions'
import { ClockPanel } from '@/components/clock-panel'
import clockStyles from './clock-panel.module.css'
import { Separator } from '@/components/ui/separator'

export type ShotClockLayout = { seconds: number; status: string; resetButtons: ReactNode; toggleButton: ReactNode; settingsMenu: ReactNode; utilities: ReactNode }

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
  renderLayout?: (parts: ShotClockLayout) => ReactNode
  settingsDetails?: ReactNode
}

export function ShotClockControls({ inline = false, remainingMs, running, gameRunning, visible, fullSeconds, shortSeconds, disabled, onAction, renderLayout, settingsDetails }: ShotClockControlProps) {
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
  const VisibilityIcon = renderLayout ? (visible ? MonitorIcon : MonitorOffIcon) : (visible ? EyeIcon : EyeOffIcon)
  const visibilityButton = <Button type="button" size={renderLayout ? 'xl' : 'default'} variant={renderLayout ? 'ghost' : 'outline'} className="min-h-11" disabled={disabled} aria-pressed={visible} onClick={() => onAction({ type: 'shot-visibility' })}>
    <VisibilityIcon data-icon="inline-start" />
    {renderLayout ? (visible ? 'Scoreboard visible' : 'Scoreboard hidden') : (visible ? 'Visible' : 'Hidden')}
  </Button>
  const soundButton = <div className="flex flex-wrap items-center gap-2">
    <Button type="button" variant="ghost" size={renderLayout ? 'xl' : 'default'} className="min-h-11" disabled={disabled} aria-pressed={soundEnabled} onClick={toggleSound}>
      {soundEnabled ? <Volume2Icon data-icon="inline-start" /> : <VolumeXIcon data-icon="inline-start" />}
      {soundEnabled ? 'Sound on' : 'Sound off'}
    </Button>
    {soundError && <span role="alert" className="text-sm text-destructive">Sound unavailable. Watch the clock for zero.</span>}
  </div>
  const settings = <>
    <ShotClockAdjustment key={ticking ? 'running' : remainingMs} inputId={inputId} remainingMs={remainingMs} disabled={disabled || ticking}
      onSave={(ms) => onAction({ type: 'shot-set', remainingMs: ms })} />
    {ticking && <p className="text-sm text-muted-foreground">Stop the shot clock to adjust it.</p>}

    {!renderLayout && soundButton}
  </>
  const toggleButton = <Button type="button" size={renderLayout ? 'xl' : 'default'} data-clock-action={inline || renderLayout ? 'compact' : 'large'} variant={renderLayout ? 'secondary' : 'outline'} disabled={disabled || !gameRunning || atZero}
      aria-label={ticking ? 'Pause shot clock' : 'Start shot clock'} onClick={() => onAction({ type: 'shot-toggle' })}>
      {renderLayout ? (ticking ? 'Pause shot clock' : 'Start shot clock') : (ticking ? 'Pause' : 'Start')}
    </Button>
  const resetButtons = ([['Full', fullSeconds], ['Short', shortSeconds]] as const).map(([label, duration]) => <Button key={label} type="button" size={renderLayout ? 'xl' : 'default'} data-clock-action={inline || renderLayout ? 'compact' : 'large'} variant="outline" disabled={disabled}
      aria-label={`${label} reset shot clock to ${duration} seconds`}
      onClick={() => onAction({ type: 'shot-reset', preset: label === 'Full' ? 'full' : 'short' })}>{renderLayout ? `${duration} sec` : `Reset ${duration}s`}</Button>)
  const status = atZero ? 'At zero · Reset for next possession' : ticking ? 'Running' : gameRunning ? 'Paused · Game clock running' : 'Paused'
  const settingsMenu = <Popover>
    <PopoverTrigger render={<Button variant="ghost" size={renderLayout ? 'xl' : 'icon'} className="min-h-11 min-w-11" aria-label="Shot clock settings" />}>{renderLayout ? <SettingsIcon /> : <MoreHorizontalIcon />}</PopoverTrigger>
    <PopoverContent><PopoverTitle>Shot clock settings</PopoverTitle>{!renderLayout && visibilityButton}{settings}{settingsDetails}</PopoverContent>
  </Popover>

  if (renderLayout) return renderLayout({ seconds, status, resetButtons, toggleButton, settingsMenu, utilities: <>{soundButton}<Separator orientation="vertical" />{visibilityButton}</> })

  return <ClockPanel label="Shot clock" reading={seconds} status={status} settings={settingsMenu} compact={inline}
    tone={atZero ? 'danger' : seconds <= 5 ? 'warning' : 'normal'}
    footer={<span>{!visible ? 'Hidden on scoreboard · Timing active' : 'Starts with game clock · Pause independently'}</span>}>
    <div className={`${clockStyles.shotActions} ${inline ? '[&>button]:min-h-12 [&>button]:px-3' : '[&>button]:min-h-16 [&>button]:px-2 [&>button]:text-base sm:[&>button]:text-lg'}`}>{toggleButton}{resetButtons}</div>
  </ClockPanel>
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
