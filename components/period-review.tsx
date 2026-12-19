import { Button } from '@/components/ui/button'
import { DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { periodTransition, unmarkedPlayers } from '@/lib/period-review'
import type { LiveState } from '@/lib/live-scoring'

export function PeriodReview({ view, pending, blocked, onCancel, onConfirm }: {
  view: LiveState; pending: boolean; blocked: string | null; onCancel: () => void; onConfirm: () => void
}) {
  const transition = periodTransition(view.period, view.format.periodCount, view.home.score, view.away.score)
  const line = view.periodScores.find((item) => item.period === view.period)
  const unmarked = unmarkedPlayers(view)
  return <>
    <DialogHeader>
      <DialogTitle>{transition.action === 'finish' ? 'Review the final score' : `End ${transition.current.toLowerCase()}?`}</DialogTitle>
      <DialogDescription>Check both teams before continuing. To correct a play, return to scoring.</DialogDescription>
    </DialogHeader>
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
        ? 'The result and player statistics will be saved. Only players marked Played count as appearances.'
        : view.period >= view.format.periodCount ? 'Team fouls and bonus status carry into every overtime.'
        : 'Team fouls reset for the new period. The score, player statistics and personal fouls carry forward.'}</p>
      {transition.action === 'period' && view.period >= view.format.periodCount && <p className="mt-2 font-medium">The scores are tied. Overtime is required.</p>}
    </div>
    {unmarked.length > 0 && <div className="grid gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
      <p className="font-semibold">Check unmarked players</p>
      {unmarked.map(({ team, players }) => <p key={players[0].rosterId} className="wrap-anywhere">
        <strong>{team} ({players.length})</strong> · {players.map((p) => p.jersey === null ? p.name : `#${p.jersey}`).join(', ')}
      </p>)}
      <p>If anyone played without recording a statistic, go back and mark them Played. You can finish with the others unmarked.</p>
    </div>}
    {blocked && <p role="status" className="text-sm text-amber-700 dark:text-amber-400">{blocked}</p>}
    <DialogFooter><Button autoFocus variant="outline" disabled={pending} onClick={onCancel}>Back to scoring</Button><Button disabled={pending || !!blocked} onClick={onConfirm}>{pending ? 'Saving…' : transition.confirm}</Button></DialogFooter>
  </>
}
