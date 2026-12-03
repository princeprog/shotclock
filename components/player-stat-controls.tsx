'use client'

import { ChevronDownIcon } from 'lucide-react'
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from '@/components/ui/collapsible'
import { Button } from '@/components/ui/button'
import type { LivePlayer, Participation } from '@/lib/live-scoring'

const stats = [['points', 'PTS', 'Points'], ['rebounds', 'REB', 'Rebounds'], ['assists', 'AST', 'Assists'], ['steals', 'STL', 'Steals'], ['blocks', 'BLK', 'Blocks'], ['turnovers', 'TO', 'Turnovers'], ['fouls', 'PF', 'Personal fouls']] as const
const statuses = [['played', 'Played'], ['dnp', 'DNP'], ['unmarked', 'Not marked']] as const

export function PlayerStatControls({ player, disabled, onParticipation }: {
  player: LivePlayer; disabled: boolean; onParticipation: (rosterId: string, status: Participation) => void
}) {
  const hasStats = stats.some(([key]) => player[key] > 0)
  const status = player.participation ?? (hasStats ? 'played' : 'unmarked')
  return <div className="grid gap-3">
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(2rem,1fr))] gap-1 rounded-lg border bg-muted/30 px-2 py-3 text-center">
      {stats.map(([key, short, name]) => <div key={key} className="min-w-0">
        <dt className="text-[10px] font-medium text-muted-foreground"><abbr title={name} className="no-underline">{short}</abbr></dt>
        <dd className="mt-1 text-lg leading-none font-semibold tabular-nums">{player[key]}</dd>
      </div>)}
    </dl>
    <Collapsible className="rounded-lg border">
      <CollapsibleTrigger render={<Button variant="ghost" className="min-h-11 w-full justify-between px-3 text-xs" />}>
        <span className="text-muted-foreground">Participation</span><span className="ml-auto">{statuses.find(([value]) => value === status)?.[1]}</span><ChevronDownIcon className="size-3.5" />
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t p-3">
        <div role="group" aria-label={`Participation for ${player.name}`} className="grid grid-cols-3 gap-1.5">
          {statuses.map(([value, label]) => <Button key={value} type="button" variant={status === value ? 'secondary' : 'outline'} aria-pressed={status === value}
            disabled={disabled || (hasStats && value !== 'played')} className="h-auto min-h-11 px-1 py-2 text-xs whitespace-normal" onClick={() => onParticipation(player.rosterId, value)}>{label}</Button>)}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{status === 'dnp' ? 'Did not play. Mark Played before recording statistics.' : status === 'played' ? 'Counts as an appearance, including with zero stats.' : 'Recording a statistic automatically marks this player Played.'}</p>
      </CollapsibleContent>
    </Collapsible>
    {status === 'dnp' && <p role="status" className="text-xs text-amber-700 dark:text-amber-400">Marked DNP. Open Participation and choose Played to record statistics.</p>}
  </div>
}
