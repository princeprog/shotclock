'use client'

import type { LivePlayer } from '@/lib/live-scoring'

const stats = [['points', 'PTS', 'Points'], ['rebounds', 'REB', 'Rebounds'], ['assists', 'AST', 'Assists'], ['steals', 'STL', 'Steals'], ['blocks', 'BLK', 'Blocks'], ['turnovers', 'TO', 'Turnovers'], ['fouls', 'PF', 'Personal fouls']] as const

export function PlayerStatControls({ player }: { player: LivePlayer }) {
  return <dl className="grid grid-cols-[repeat(auto-fit,minmax(2rem,1fr))] gap-1 rounded-lg border bg-muted/30 px-2 py-3 text-center">
    {stats.map(([key, short, name]) => <div key={key} className="min-w-0">
      <dt className="text-[10px] font-medium text-muted-foreground"><abbr title={name} className="no-underline">{short}</abbr></dt>
      <dd className="mt-1 text-lg leading-none font-semibold tabular-nums">{player[key]}</dd>
    </div>)}
  </dl>
}
