'use client'

import { useId, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { leagueRequest } from '@/lib/league-client'
import { parseGameClock } from '@/lib/clock-controls'
import { describePlay, formatClock, periodLabel, type LivePlay, type LiveState, type OutboxItem, type PendingPlay, type PlayCorrectionValue, type PlayKind } from '@/lib/live-scoring'

const kinds: [PlayKind, string][] = [['points', 'Points'], ['rebound', 'Rebound'], ['assist', 'Assist'], ['steal', 'Steal'], ['block', 'Block'], ['turnover', 'Turnover'], ['foul', 'Foul'], ['timeout', 'Timeout']]
type Correction = Extract<OutboxItem, { type: 'correct' }>

export function PlayHistory({ view, enabled, canEdit, onCorrect, onUndo }: {
  view: LiveState; enabled: boolean; canEdit: boolean; onCorrect: (item: Correction) => void; onUndo: (play: LivePlay) => void
}) {
  const client = useQueryClient()
  const path = `games/${view.gameId}/live/events`
  const history = useQuery({ queryKey: ['league', path], queryFn: ({ signal }) => leagueRequest<LivePlay[]>(path, client, 'GET', undefined, { signal }), enabled, refetchInterval: enabled ? 10000 : false })
  const [editing, setEditing] = useState<LivePlay | null>(null)
  const plays = new Map((history.data ?? []).map((play) => [play.id, play]))
  for (const play of view.plays) {
    const stored = plays.get(play.id)
    if (!stored || play.pending || (play.revision ?? 0) > (stored.revision ?? 0) || (play.voided && !stored.voided)) plays.set(play.id, { ...play, corrections: stored?.corrections })
  }
  const rows = [...plays.values()].sort((a, b) => Number(!!b.pending) - Number(!!a.pending) || b.sequence - a.sequence)
  const describe = (value: PlayCorrectionValue) => {
    const team = [view.home, view.away].find((side) => side.seasonTeamId === value.seasonTeamId)
    const player = team?.players.find((p) => p.rosterId === value.rosterId)
    return `${describePlay({ ...value, player: player ? `#${player.jersey ?? '–'} ${player.name}` : null })} · ${team?.name ?? 'Team'} · ${periodLabel(value.period, view.format.periodCount)}${value.clockMs === null ? '' : ` ${formatClock(value.clockMs)}`}`
  }
  return <section className="grid gap-3" aria-label="Play history">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Play history</h3><span className="text-xs text-muted-foreground">{history.data ? `${rows.length} ${rows.length === 1 ? 'play' : 'plays'} · latest first` : 'Recent plays'}</span></div>
    {history.isError && <p role="alert" className="text-sm text-destructive">Couldn’t load full history. <Button variant="link" onClick={() => void history.refetch()}>Try again</Button></p>}
    {rows.length ? <ol className="max-h-[32rem] divide-y overflow-y-auto rounded-lg border">
      {rows.map((play) => <li key={play.id} className="grid gap-2 px-3 py-3 sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1 basis-48"><p className={play.voided ? 'text-sm text-muted-foreground line-through' : 'text-sm font-medium'}>{describePlay(play)}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{play.seasonTeamId === view.home.seasonTeamId ? view.home.name : play.seasonTeamId === view.away.seasonTeamId ? view.away.name : ''} · {periodLabel(play.period, view.format.periodCount)}{play.clockMs !== null && ` ${formatClock(play.clockMs)}`}{play.voided ? ' · Undone' : play.pending ? ' · Waiting to sync' : ''}</p></div>
          {!play.voided && play.kind !== 'period_end' && <div className="flex gap-1">
            <Button type="button" variant="outline" className="min-h-12" disabled={!canEdit || !!play.pending} aria-label={`Correct ${describePlay(play)}`} onClick={() => setEditing(play)}>Correct</Button>
            <Button type="button" variant="ghost" className="min-h-12" disabled={!canEdit || !!play.pending} aria-label={`Undo ${describePlay(play)}`} onClick={() => onUndo(play)}>Undo</Button>
          </div>}
        </div>
        {!!play.corrections?.length && <details className="text-xs"><summary className="cursor-pointer py-2 text-muted-foreground">{play.corrections.length} {play.corrections.length === 1 ? 'correction' : 'corrections'}</summary>
          <ol className="mt-1 grid gap-3 border-l pl-3">{play.corrections.map((correction) => <li key={correction.id} className="grid gap-1">
            <p className="text-muted-foreground">Before: {describe(correction.before)}</p><p>After: {describe(correction.after)}</p>
            <p className="text-muted-foreground">{correction.by} · {new Date(correction.at).toLocaleString()}{correction.reason && ` · ${correction.reason}`}</p>
          </li>)}</ol>
        </details>}
      </li>)}
    </ol> : <p className="py-6 text-center text-sm text-muted-foreground">No plays recorded yet.</p>}
    <Dialog open={!!editing} onOpenChange={(open) => { if (!open) setEditing(null) }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {editing && <CorrectionForm key={editing.id} play={editing} view={view} disabled={!canEdit} onCancel={() => setEditing(null)} onSave={(event, reason) => {
          onCorrect({ type: 'correct', commandId: crypto.randomUUID(), eventId: editing.id, expectedRevision: editing.revision ?? 0, previous: editing, sourceVersion: view.version, event, reason })
          setEditing(null)
        }} />}
      </DialogContent>
    </Dialog>
  </section>
}

function CorrectionForm({ play, view, disabled, onCancel, onSave }: {
  play: LivePlay; view: LiveState; disabled: boolean; onCancel: () => void; onSave: (event: PendingPlay, reason: string) => void
}) {
  const id = useId()
  const [teamId, setTeamId] = useState(play.seasonTeamId ?? '')
  const [rosterId, setRosterId] = useState(play.rosterId ?? '')
  const [kind, setKind] = useState<PlayKind>(play.kind === 'period_end' ? 'points' : play.kind)
  const [error, setError] = useState('')
  const team = [view.home, view.away].find((side) => side.seasonTeamId === teamId)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (disabled) return
    const data = new FormData(event.currentTarget)
    const period = Number(data.get('period'))
    const max = (period > view.format.periodCount ? view.format.overtimeMinutes : view.format.periodMinutes) * 60000
    const ms = parseGameClock(String(data.get('minutes')), String(data.get('seconds')), max)
    if (ms === null) { setError(`Time must be between zero and ${formatClock(max)}.`); event.currentTarget.querySelector<HTMLInputElement>('[name="minutes"]')?.focus(); return }
    onSave({ id: play.id, kind, seasonTeamId: teamId, ...(kind !== 'timeout' ? { rosterId } : {}), ...(kind === 'points' ? { points: Number(data.get('points')) } : {}), period, clockMs: ms, recordedAt: new Date().toISOString() }, String(data.get('reason') ?? '').trim())
  }
  const selectClass = 'w-full [&_select]:min-h-12 [&_select]:text-base'
  return <form className="grid gap-4" onSubmit={submit} aria-labelledby={`${id}-title`}>
    <DialogHeader><DialogTitle id={`${id}-title`}>Correct play</DialogTitle><DialogDescription>{describePlay(play)}. The original entry and this correction remain in history.</DialogDescription></DialogHeader>
    <Field><FieldLabel htmlFor={`${id}-team`}>Team</FieldLabel><NativeSelect id={`${id}-team`} name="team" className={selectClass} required value={teamId} onChange={(e) => { setTeamId(e.target.value); setRosterId('') }}>
      {[view.home, view.away].map((side) => <NativeSelectOption key={side.seasonTeamId} value={side.seasonTeamId ?? ''}>{side.name}</NativeSelectOption>)}
    </NativeSelect></Field>
    <Field><FieldLabel htmlFor={`${id}-kind`}>Statistic</FieldLabel><NativeSelect id={`${id}-kind`} name="kind" className={selectClass} value={kind} onChange={(e) => setKind(e.target.value as PlayKind)}>
      {kinds.map(([value, name]) => <NativeSelectOption key={value} value={value}>{name}</NativeSelectOption>)}
    </NativeSelect></Field>
    {kind !== 'timeout' && <Field><FieldLabel htmlFor={`${id}-player`}>Player</FieldLabel><NativeSelect id={`${id}-player`} name="player" className={selectClass} required value={rosterId} onChange={(e) => setRosterId(e.target.value)}>
      <NativeSelectOption value="" disabled>Choose a player</NativeSelectOption>{team?.players.map((player) => <NativeSelectOption key={player.rosterId} value={player.rosterId} disabled={player.participation === 'dnp'}>#{player.jersey ?? '–'} {player.name}{player.participation === 'dnp' ? ' · DNP' : ''}</NativeSelectOption>)}
    </NativeSelect></Field>}
    {kind === 'points' && <Field><FieldLabel htmlFor={`${id}-points`}>Points</FieldLabel><NativeSelect id={`${id}-points`} name="points" className={selectClass} defaultValue={play.points ?? 2}>{[1, 2, 3].map((value) => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}</NativeSelect></Field>}
    <div className="grid grid-cols-3 gap-3">
      <Field><FieldLabel htmlFor={`${id}-period`}>Period</FieldLabel><Input id={`${id}-period`} name="period" className="min-h-12" type="number" inputMode="numeric" required min={1} max={view.period} step={1} defaultValue={play.period} /></Field>
      <Field><FieldLabel htmlFor={`${id}-minutes`}>Minutes</FieldLabel><Input id={`${id}-minutes`} name="minutes" className="min-h-12" type="number" inputMode="numeric" required min={0} max={60} step={1} defaultValue={Math.floor((play.clockMs ?? 0) / 60000)} aria-describedby={error ? `${id}-error` : undefined} aria-invalid={!!error} onChange={() => setError('')} /></Field>
      <Field><FieldLabel htmlFor={`${id}-seconds`}>Seconds</FieldLabel><Input id={`${id}-seconds`} name="seconds" className="min-h-12" type="number" inputMode="decimal" required min={0} max={59.9} step={0.1} defaultValue={(Math.floor(((play.clockMs ?? 0) % 60000) / 100) / 10).toFixed(1)} onChange={() => setError('')} /></Field>
    </div>
    {error && <p id={`${id}-error`} role="alert" className="text-sm text-destructive">{error}</p>}
    <Field><FieldLabel htmlFor={`${id}-reason`}>Reason (optional)</FieldLabel><Input id={`${id}-reason`} name="reason" className="min-h-12" maxLength={240} placeholder="For example, wrong jersey number" /></Field>
    <DialogFooter><Button type="button" className="min-h-12" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" className="min-h-12" disabled={disabled}>Save correction</Button></DialogFooter>
  </form>
}
