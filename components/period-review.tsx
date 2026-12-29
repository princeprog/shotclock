import { cn } from 'cn'
import { sideColor } from '@/components/scoring-workspace'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { isTicked, periodTransition, playersWithoutPlays, type PlayedTicks } from '@/lib/period-review'
import type { LiveState } from '@/lib/live-scoring'

export function PeriodReview({ view, pending, blocked, ticks, onTick, onCancel, onConfirm }: {
  view: LiveState; pending: boolean; blocked: string | null; ticks: PlayedTicks; onTick: (changes: PlayedTicks) => void; onCancel: () => void; onConfirm: () => void
}) {
  const transition = periodTransition(view.period, view.format.periodCount, view.home.score, view.away.score)
  const line = view.periodScores.find((item) => item.period === view.period)
  const others = transition.action === 'finish' ? playersWithoutPlays(view) : []
  // Only the middle scrolls, so a long checklist never pushes the buttons out of reach or loses the first focus.
  return <div className="flex max-h-[calc(90dvh-3rem)] min-w-0 flex-col gap-5">
    <DialogHeader>
      <DialogTitle>{transition.action === 'finish' ? 'Review the final score' : `End ${transition.current.toLowerCase()}?`}</DialogTitle>
      <DialogDescription>Check both teams before continuing. To correct a play, return to scoring.</DialogDescription>
    </DialogHeader>
    {/* Rows keep their full height. Otherwise a long checklist squeezes the score table away. */}
    <div className="grid min-h-0 auto-rows-max gap-5 overflow-y-auto">
    <div className="overflow-hidden rounded-lg border">
      <table className="w-full text-sm tabular-nums">
        <caption className="sr-only">{transition.current} review</caption>
        <thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th scope="col" className="p-3 text-left font-medium">Team</th><th scope="col" className="p-3 text-right font-medium">Period pts</th><th scope="col" className="p-3 text-right font-medium">Fouls</th><th scope="col" className="p-3 text-right font-medium">Total</th></tr></thead>
        <tbody>{(['home', 'away'] as const).map((side) => <tr key={side} className="border-t"><th scope="row" className="max-w-32 break-words p-3 text-left font-medium">{view[side].name}</th><td className="p-3 text-right">{line?.[side] ?? 0}</td><td className="p-3 text-right">{view[side].teamFouls}</td><td className="p-3 text-right text-lg font-semibold">{view[side].score}</td></tr>)}</tbody>
      </table>
    </div>
    <div className="rounded-lg bg-muted/50 p-3 text-sm">
      <p className="font-medium">Next: {transition.next}</p>
      <p className="mt-1 text-muted-foreground">{transition.action === 'finish'
        ? 'The result and player statistics will be saved.'
        : view.period >= view.format.periodCount ? 'Team fouls and bonus status carry into every overtime.'
        : 'Team fouls reset for the new period. The score, player statistics and personal fouls carry forward.'}</p>
      {transition.action === 'period' && view.period >= view.format.periodCount && <p className="mt-2 font-medium">The scores are tied. Overtime is required.</p>}
    </div>
    {others.length > 0 && <section aria-labelledby="who-played" className="grid gap-3 text-sm">
      <div>
        <h3 id="who-played" className="font-semibold">Who else played?</h3>
        <p className="mt-1 text-muted-foreground">Players with a recorded play are already counted. Tick anyone else who was on the court.</p>
      </div>
      {others.map(({ side, team, players }) => {
        const all = players.every((player) => isTicked(ticks, player))
        return <fieldset key={side} disabled={pending} className="min-w-0 rounded-lg border">
          <legend className="sr-only">{team}</legend>
          <div className="flex items-center justify-between gap-2 border-b bg-muted/40 py-0.5 pr-1 pl-3">
            <p aria-hidden="true" className="flex min-w-0 items-center gap-2 font-medium"><span className={cn('size-2 shrink-0 rounded-full', sideColor[side])} /><span className="wrap-anywhere">{team}</span></p>
            <Button type="button" variant="ghost" className="min-h-11 text-xs" aria-label={`${all ? 'Clear' : 'Select'} all for ${team}`}
              onClick={() => onTick(Object.fromEntries(players.map((player) => [player.rosterId, !all])))}>{all ? 'Clear all' : 'Select all'}</Button>
          </div>
          <div className="grid gap-x-2 p-1 sm:grid-cols-2">{players.map((player) => <label key={player.rosterId} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-muted/50">
            <Checkbox disabled={pending} checked={isTicked(ticks, player)} onCheckedChange={(checked) => onTick({ [player.rosterId]: checked })} className="size-5" />
            <span className="w-6 shrink-0 text-right text-muted-foreground tabular-nums">{player.jersey ?? '–'}</span>
            <span className="min-w-0 wrap-anywhere">{player.name}</span>
          </label>)}</div>
        </fieldset>
      })}
    </section>}
    </div>
    {blocked && <p role="status" className="text-sm text-warning-ink">{blocked}</p>}
    <DialogFooter><Button autoFocus variant="outline" disabled={pending} onClick={onCancel}>Back to scoring</Button><Button disabled={pending || !!blocked} onClick={onConfirm}>{pending ? 'Saving…' : transition.confirm}</Button></DialogFooter>
  </div>
}
