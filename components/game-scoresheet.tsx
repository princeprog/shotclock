'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PrinterIcon } from 'lucide-react'
import { ScoresheetPages } from '@/components/game-scoresheet-pages'
import { printReport } from '@/components/print-report'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { scoresheetPages } from '@/lib/game-scoresheet'
import { leagueRequest } from '@/lib/league-client'
import { formatGameDateTime } from '@/lib/league-time'
import type { Audience, ScoreSheet } from '@/lib/phase6'

type Props = { gameId: string; open: boolean; onClose: () => void }

// Keep player details out of the query cache and preview UI.
function summarize(game: ScoreSheet) {
  const { type, forfeit, liveScored, division, stage, scheduledAt, timeZone, venue } = game
  return {
    type, forfeit, liveScored, division, stage, scheduledAt, timeZone, venue,
    pages: scoresheetPages(game, false).length,
    home: { name: game.home.name, score: game.home.score },
    away: { name: game.away.name, score: game.away.score },
  }
}

export function GameScoresheetDialog({ gameId, open, onClose }: Props) {
  return <Dialog open={open} onOpenChange={next => { if (!next) onClose() }}>
    {open && <ScoresheetOptions key={gameId} gameId={gameId} onClose={onClose} />}
  </Dialog>
}

function ScoresheetOptions({ gameId, onClose }: Omit<Props, 'open'>) {
  const client = useQueryClient()
  const id = useId()
  const [audience, setAudience] = useState<Audience>('internal')
  const [continuation, setContinuation] = useState(false)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])

  const path = `games/${encodeURIComponent(gameId)}/reports/scoresheet?audience=${audience}`
  const preview = useQuery({
    queryKey: ['league', path, 'summary'],
    queryFn: async ({ signal }) => {
      const result = await leagueRequest<ScoreSheet>(path, client, 'GET', undefined, { signal })
      if (result.audience !== audience) throw new Error('The requested audience is unavailable. Try again.')
      return summarize(result)
    },
    retry: false, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false,
  })
  const game = preview.data
  const print = useMutation({
    retry: false,
    networkMode: 'always',
    mutationFn: async () => {
      // Recheck access, consent and results at print time, even after a recent preview.
      const request = new AbortController()
      controller.current = request
      const fresh = await leagueRequest<ScoreSheet>(path + '&format=print', client, 'GET', undefined, { signal: request.signal })
      if (request.signal.aborted) return
      if (fresh.audience !== audience || fresh.type !== game?.type) {
        void preview.refetch()
        throw new Error('The game changed. Review the updated preview before printing.')
      }
      await printReport(
        <ScoresheetPages game={fresh} continuation={continuation} />,
        `${fresh.home.name} vs ${fresh.away.name} - ${fresh.type === 'final' ? 'Final report' : 'Scoresheet'}`,
        'portrait',
      )
    },
  })

  return <DialogContent className="max-h-[92dvh] grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto overscroll-contain p-4 sm:max-w-lg sm:p-6">
    <DialogHeader className="gap-1.5 pr-8">
      <DialogTitle className="text-lg font-semibold">{game?.type === 'final' ? 'Print final report' : 'Print scoresheet'}</DialogTitle>
      <DialogDescription>Choose who will receive this copy. You can also save a PDF from the print window.</DialogDescription>
    </DialogHeader>
    <div className="space-y-2">
      <p id={id} className="font-medium">Audience</p>
      <RadioGroup aria-labelledby={id} aria-describedby={id + '-help'} value={audience} disabled={print.isPending}
        className="grid-cols-2 gap-2" onValueChange={value => {
          if (value === 'internal' || value === 'shareable') {
            print.reset()
            setAudience(value)
          }
        }}>
        {(['internal', 'shareable'] as const).map(option => (
          <Label key={option} className="min-h-11 cursor-pointer rounded-lg border px-3 has-data-checked:border-foreground has-data-checked:bg-muted/40">
            <RadioGroupItem value={option} />
            {option === 'internal' ? 'Internal' : 'Shareable'}
          </Label>
        ))}
      </RadioGroup>
      <p id={id + '-help'} className="text-xs leading-relaxed text-muted-foreground">
        {audience === 'internal'
          ? 'For organizers and game officials only. Keep the printed copy private.'
          : 'Requires a published league and an active or completed season. Pregame rosters are blank. Final reports show only approved players. Saved copies cannot be recalled.'}
      </p>
    </div>
    {preview.isError ? <div className="space-y-2">
      <p role="alert" className="text-destructive">{preview.error.message}</p>
      <Button type="button" size="sm" variant="outline" onClick={() => void preview.refetch()}>Try again</Button>
    </div> : game ? <>
      <Preview game={game} continuation={continuation} />
      {game.type === 'pregame' && <Label className="items-start leading-snug">
        <Checkbox className="mt-0.5" disabled={print.isPending} checked={continuation} onCheckedChange={setContinuation} />
        <span>Add a continuation sheet
          <span className="mt-1 block text-xs font-normal text-muted-foreground">Covers points 145–288 and overtime periods 3–10.</span>
        </span>
      </Label>}
    </> : <p className="text-muted-foreground">{preview.isPaused ? 'Connect to the internet to load this game.' : 'Loading game…'}</p>}
    {print.isError && <p role="alert" className="text-destructive">{print.error.message}</p>}
    <DialogFooter>
      <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
      <Button type="button" disabled={!game || preview.isError || preview.isFetching || print.isPending} onClick={() => print.mutate()}>
        <PrinterIcon aria-hidden="true" />{print.isPending ? 'Preparing…' : 'Print / Save as PDF'}
      </Button>
    </DialogFooter>
  </DialogContent>
}

function Preview({ game, continuation }: { game: ReturnType<typeof summarize>; continuation: boolean }) {
  const count = game.pages + (game.type === 'pregame' && continuation ? 1 : 0)
  const content = game.type === 'pregame' ? 'Rosters and running score'
    : game.forfeit ? 'Forfeit' : !game.liveScored ? 'Manual result' : 'Final score and statistics'
  return <section aria-label="Print preview" className="rounded-lg border [overflow-wrap:anywhere]">
    <div className="border-b bg-muted/35 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
      <p className="font-medium text-foreground">{game.division} · {game.stage.replaceAll('_', ' ')}</p>
      {formatGameDateTime(game.scheduledAt, game.timeZone)} · {game.venue || 'Venue to be confirmed'}
    </div>
    <div className="space-y-2 px-4 py-3">
      {(['home', 'away'] as const).map(side => <div key={side} className="flex items-baseline gap-3">
        <span className="w-9 shrink-0 text-xs text-muted-foreground">{side === 'home' ? 'Home' : 'Away'}</span>
        <b className="grow font-medium">{game[side].name}</b>
        <span className="font-semibold tabular-nums">{game[side].score}</span>
      </div>)}
    </div>
    <p className="flex justify-between gap-2 border-t px-4 py-2 text-xs text-muted-foreground">
      {content}<span className="shrink-0">{count} {count === 1 ? 'page' : 'pages'}</span>
    </p>
  </section>
}
