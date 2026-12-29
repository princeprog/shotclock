'use client'

import { useState, type FormEvent, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { PencilIcon, Trash2Icon } from 'lucide-react'
import { cn } from 'cn'
import { otherPlays, shots } from '@/components/scoring-workspace'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { leagueRequest } from '@/lib/league-client'
import { describePlay, formatClock, periodLabel, type LivePlay, type LiveState, type OutboxItem, type PendingPlay, type PlayCorrectionValue, type PlayKind } from '@/lib/live-scoring'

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
  const place = (play: LivePlay) => [
    play.seasonTeamId === view.home.seasonTeamId ? view.home.name : play.seasonTeamId === view.away.seasonTeamId ? view.away.name : null,
    `${periodLabel(play.period, view.format.periodCount)}${play.clockMs === null ? '' : ` ${formatClock(play.clockMs)}`}`,
    play.voided ? 'Removed' : play.pending ? 'Waiting to sync' : null,
  ].filter(Boolean).join(' · ')
  return <section className="grid gap-3" aria-label="Plays">
    {history.isError && <p role="alert" className="text-sm text-destructive">Couldn’t load every play. <Button variant="link" onClick={() => void history.refetch()}>Try again</Button></p>}
    {rows.length ? <ol className="divide-y rounded-lg border">
      {rows.map((play) => {
        const summary = <span className="min-w-0 flex-1">
          <span className={cn('block text-sm font-medium wrap-anywhere', play.voided && 'font-normal text-muted-foreground line-through')}>{describePlay(play)}</span>
          <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{place(play)}</span>
        </span>
        return <li key={play.id} className="grid">
          {canEdit && !play.pending && !play.voided && play.kind !== 'period_end'
            ? <Button type="button" variant="ghost" aria-haspopup="dialog" className="h-auto min-h-14 w-full justify-start gap-3 rounded-none px-3 py-2 text-left whitespace-normal" onClick={() => setEditing(play)}>
              {summary}<span className="sr-only">Change</span><PencilIcon aria-hidden="true" className="text-muted-foreground" />
            </Button>
            : <div className="flex min-h-14 items-center px-3 py-2">{summary}</div>}
          {!!play.corrections?.length && <details className="px-3 pb-2 text-xs"><summary className="cursor-pointer py-2 text-muted-foreground">Changed {play.corrections.length === 1 ? 'once' : `${play.corrections.length} times`}</summary>
            <ol className="mt-1 grid gap-3 border-l pl-3">{play.corrections.map((correction) => <li key={correction.id} className="grid gap-1">
              <p className="text-muted-foreground">Before: {describe(correction.before)}</p><p>After: {describe(correction.after)}</p>
              <p className="text-muted-foreground">{correction.by} · {new Date(correction.at).toLocaleString()}{correction.reason && ` · ${correction.reason}`}</p>
            </li>)}</ol>
          </details>}
        </li>
      })}
    </ol> : <p className="py-6 text-center text-sm text-muted-foreground">No plays recorded yet.</p>}
    <Dialog open={!!editing} onOpenChange={(open) => { if (!open) setEditing(null) }}>
      <DialogContent className="max-h-[92dvh] gap-5 overflow-y-auto p-5 sm:max-w-lg">
        {editing && <EditPlay key={editing.id} play={editing} view={view} disabled={!canEdit} onCancel={() => setEditing(null)}
          onRemove={() => { onUndo(editing); setEditing(null) }}
          onSave={(event) => {
            onCorrect({ type: 'correct', commandId: crypto.randomUUID(), eventId: editing.id, expectedRevision: editing.revision ?? 0, previous: editing, sourceVersion: view.version, event })
            setEditing(null)
          }} />}
      </DialogContent>
    </Dialog>
  </section>
}

function Choices({ legend, className, children }: { legend: string; className?: string; children: ReactNode }) {
  return <fieldset className="min-w-0"><legend className="mb-2 text-xs font-medium text-muted-foreground">{legend}</legend><div className={cn('grid gap-2', className)}>{children}</div></fieldset>
}

// A native radio button drawn as a button, so arrow keys and screen readers work as usual.
function Choice({ name, checked, onChoose, className, children }: { name: string; checked: boolean; onChoose: () => void; className?: string; children: ReactNode }) {
  return <label className={cn('relative flex min-h-11 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-md border bg-background px-2 py-1.5 text-center text-sm font-medium has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50', className)}>
    <input type="radio" name={name} checked={checked} onChange={onChoose} className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0" />
    {children}
  </label>
}

const playChoices: { kind: PlayKind; points?: number; label: string }[] = [
  ...shots.map((points) => ({ kind: 'points' as const, points, label: `+${points}` })), { kind: 'foul', label: 'Foul' },
  ...otherPlays.map(([kind, label]) => ({ kind, label })),
]

function EditPlay({ play, view, disabled, onCancel, onRemove, onSave }: {
  play: LivePlay; view: LiveState; disabled: boolean; onCancel: () => void; onRemove: () => void; onSave: (event: PendingPlay) => void
}) {
  const [teamId, setTeamId] = useState(play.seasonTeamId ?? '')
  const [rosterId, setRosterId] = useState(play.rosterId)
  const [choice, setChoice] = useState({ kind: play.kind as PlayKind, points: play.points ?? undefined })
  const [period, setPeriod] = useState(play.period)
  const timeout = play.kind === 'timeout'
  const team = [view.home, view.away].find((side) => side.seasonTeamId === teamId)
  const changed = teamId !== play.seasonTeamId || rosterId !== play.rosterId || choice.kind !== play.kind || (choice.points ?? null) !== play.points || period !== play.period
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (disabled || !changed || (!timeout && !rosterId)) return
    onSave({ id: play.id, kind: choice.kind, ...(choice.points ? { points: choice.points } : {}), seasonTeamId: teamId, ...(rosterId ? { rosterId } : {}), period, clockMs: play.clockMs, recordedAt: new Date().toISOString() })
  }
  return <form className="grid min-w-0 gap-5" onSubmit={submit}>
    <DialogHeader className="pr-8"><DialogTitle className="text-lg leading-tight font-semibold">Change play</DialogTitle><DialogDescription>{describePlay(play)}. The original stays in the history.</DialogDescription></DialogHeader>
    <Choices legend="Team" className="grid-cols-2">
      {[view.home, view.away].map((side) => <Choice key={side.seasonTeamId} name="team" checked={side.seasonTeamId === teamId} onChoose={() => { setTeamId(side.seasonTeamId ?? ''); setRosterId(null) }}><span className="wrap-anywhere">{side.name}</span></Choice>)}
    </Choices>
    {!timeout && <>
      <Choices legend="Player" className="grid-cols-2">
        {team?.players.map((player) => <Choice key={player.rosterId} name="player" checked={player.rosterId === rosterId} onChoose={() => setRosterId(player.rosterId)} className="justify-start text-left">
          <span className="w-5 shrink-0 text-right tabular-nums opacity-70">{player.jersey ?? '–'}</span><span className="min-w-0 wrap-anywhere">{player.name}</span>
        </Choice>)}
      </Choices>
      <Choices legend="Play" className="grid-cols-3 sm:grid-cols-4">
        {playChoices.map(({ kind, points, label }) => <Choice key={label} name="play" checked={choice.kind === kind && choice.points === points} onChoose={() => setChoice({ kind, points })}>{label}</Choice>)}
      </Choices>
    </>}
    {/* A play in the wrong period also counts toward the wrong team fouls. A timed timeout stays with its countdown. */}
    {view.period > 1 && !(timeout && view.timing) && <Choices legend="Period" className="grid-cols-4">
      {Array.from({ length: view.period }, (_, index) => index + 1).map((value) => <Choice key={value} name="period" checked={value === period} onChoose={() => setPeriod(value)}>{periodLabel(value, view.format.periodCount)}</Choice>)}
    </Choices>}
    <DialogFooter className="sm:justify-between">
      <Button type="button" variant="destructive" className="min-h-11" disabled={disabled} onClick={onRemove}><Trash2Icon data-icon="inline-start" />Remove play</Button>
      <span className="flex flex-col-reverse gap-2 sm:flex-row">
        <Button type="button" className="min-h-11" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" className="min-h-11" disabled={disabled || !changed || (!timeout && !rosterId)}>Save change</Button>
      </span>
    </DialogFooter>
  </form>
}
