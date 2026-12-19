'use client'

import { useId, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { DownloadIcon, FileSpreadsheetIcon, FileTextIcon, LockKeyholeIcon, PrinterIcon, Share2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { LoadError } from '@/components/organization-management'
import { printReport } from '@/components/print-report'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useWorkspace } from '@/components/workspace-context'
import { leagueRequest } from '@/lib/league-client'
import { formatGameDateTime, zonedDate } from '@/lib/league-time'
import type { Audience, PlayerStatRow, ScheduleRow, SeasonReport, StandingRow } from '@/lib/phase6'
import { downloadReport } from '@/lib/report-file'
import {
  checkedReport, orderedPlayers, printTables, reportDates, reportPath, reportSheets, reportTitles, scheduleBounds,
  type PlayerOrder, type ReportData, type ReportFilters, type ReportFormat,
} from '@/lib/season-reports'

type ExportProps = ReportFilters & { playerOrder?: PlayerOrder; teamName?: string }

const formats = {
  xlsx: { name: 'Excel', icon: FileSpreadsheetIcon },
  csv: { name: 'CSV', icon: FileTextIcon },
  print: { name: 'Print / PDF', icon: PrinterIcon },
}
const statuses = { scheduled: 'Scheduled & live', completed: 'Final results' }

async function fetchReport(client: QueryClient, path: string, { kind, playerOrder }: ExportProps, audience: Audience, signal?: AbortSignal): Promise<ReportData> {
  async function get<T>() {
    return checkedReport(await leagueRequest<SeasonReport<T>>(path, client, 'GET', undefined, { signal }), audience)
  }
  if (kind === 'schedule') return { ...await get<ScheduleRow>(), kind }
  if (kind === 'standings') return { ...await get<StandingRow>(), kind }
  const data = await get<PlayerStatRow>()
  return { ...data, kind, rows: playerOrder ? orderedPlayers(data.rows, playerOrder) : data.rows }
}

function SeasonPrint({ data, metadata }: { data: ReportData; metadata: string[] }) {
  const playerStats = data.kind === 'player-stats'
  const numericStart = playerStats ? 3 : data.kind === 'standings' ? 2 : 7
  return <article className="text-[10pt] leading-snug text-black">
    <header className="mb-4 break-after-avoid border-b-2 border-black pb-3">
      <h1 className="mb-1 text-xl font-bold">{reportTitles[data.kind]}</h1>
      {metadata.map((line, i) => <p key={i} className="wrap-anywhere">{line}</p>)}
    </header>
    {printTables(data).map(table => <table key={table.name} className="mb-4 w-full border-collapse text-[9pt] tabular-nums">
      <thead className="table-header-group">
        <tr><th colSpan={table.headers.length} className="border-b border-black py-1.5 text-left text-[11pt]">
          <span className="float-right pl-3 text-[9pt] font-medium">{data.audience === 'internal' ? 'Internal use only' : 'Shareable'} · {data.season}</span>
          {table.name}
        </th></tr>
        <tr>{table.headers.map((h, i) => <th key={h} scope="col" className={`border-b border-black px-1 py-1.5 ${i >= numericStart ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr>
      </thead>
      <tbody>
        {table.rows.map((row, i) => <tr className="break-inside-avoid border-b border-neutral-400" key={i}>
          {row.map((cell, j) => {
            const Cell = j === (playerStats ? 2 : data.kind === 'standings' ? 1 : 0) ? 'th' : 'td'
            return <Cell key={j} scope={Cell === 'th' ? 'row' : undefined}
              className={`px-1 py-1.5 align-top whitespace-pre-line ${j >= numericStart ? 'text-right' : 'text-left wrap-anywhere'}`}>
              {cell ?? '—'}
            </Cell>
          })}
        </tr>)}
      </tbody>
    </table>)}
  </article>
}

function Sample({ data }: { data: ReportData }) {
  const unit = { schedule: 'game', standings: 'team', 'player-stats': 'player' }[data.kind]
  const count = data.rows.length
  if (!count) return <p className="py-3 text-center text-muted-foreground" role="status">No {unit}s match these filters and audience.</p>
  const items = data.kind === 'schedule'
    ? data.rows.slice(0, 3).map(r => [r.home + ' vs ' + r.away, formatGameDateTime(r.scheduledAt, data.timeZone)])
    : data.kind === 'standings'
      ? data.rows.slice(0, 3).map(r => [r.rank + '. ' + r.team, r.division + ' · ' + r.wins + ' W / ' + r.losses + ' L'])
      : data.rows.slice(0, 3).map(r => [r.name, r.team + ' · ' + r.games + ' GP'])
  return <div className="overflow-hidden rounded-lg border text-xs">
    <p role="status" className="flex flex-wrap justify-between gap-1 bg-muted/50 px-3 py-2 font-medium">
      <span>Preview{count > items.length && ' · First ' + items.length}</span>
      <span className="tabular-nums">{count} {unit}{count === 1 ? '' : 's'} in report</span>
    </p>
    <ul>{items.map(([name, detail], i) => <li key={i} className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 border-t px-3 py-2 wrap-anywhere">
      <span className="font-medium">{name}</span><span className="text-muted-foreground">{detail}</span>
    </li>)}</ul>
  </div>
}

export function ReportExport(props: ExportProps) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const { organization } = useWorkspace()
  if (!organization || organization.suspended_at || !['owner', 'admin'].includes(organization.role)) return null
  return <Dialog open={open} onOpenChange={next => { if (!busy) setOpen(next) }}>
    <DialogTrigger render={<Button type="button" variant="outline" />}>
      <DownloadIcon aria-hidden="true" data-icon="inline-start" />Export
    </DialogTrigger>
    {open && <ExportDialog key={props.seasonId} initial={props} setBusy={setBusy} close={() => setOpen(false)} />}
  </Dialog>
}

function ExportDialog({ initial, close, setBusy }: { initial: ExportProps; close: () => void; setBusy: (value: boolean) => void }) {
  const { league, season, divisions } = useWorkspace()
  const { kind, teamId, teamName, search } = initial
  const zone = league?.time_zone || 'UTC'
  const client = useQueryClient()
  const group = useId()
  const [audience, setAudience] = useState<Audience>('internal')
  const [format, setFormat] = useState<ReportFormat>('xlsx')
  const [divisionId, setDivisionId] = useState(initial.divisionId ?? '')
  const [status, setStatus] = useState(initial.status)
  const [dates, setDates] = useState(() => reportDates(initial, zone))
  const badDates = !!dates.first && !!dates.last && dates.last < dates.first
  const bounds = useMemo(() => scheduleBounds(dates, zone), [dates, zone])
  const filters = { ...initial, divisionId, status, ...bounds }
  const path = reportPath(filters, audience)
  const canShare = season && season.status !== 'draft' && league && 'published_at' in league && !!league.published_at
  const enabled = !badDates && (audience === 'internal' || !!canShare)
  const preview = useQuery({
    queryKey: ['league', path, 'preview', initial.playerOrder],
    queryFn: ({ signal }) => fetchReport(client, path, filters, audience, signal),
    enabled, retry: false, gcTime: 0, networkMode: 'always',
  })
  const divisionName = divisions.data?.find(item => item.id === divisionId)?.name
  const action = useMutation({
    networkMode: 'always',
    retry: false,
    onMutate: () => setBusy(true),
    onError: () => { void preview.refetch() },
    onSettled: () => setBusy(false),
    mutationFn: async () => {
      // Never generate files from a cached preview. Permissions or scores may have changed.
      const data = await fetchReport(client, reportPath(filters, audience, format), filters, audience)
      if (!data.rows.length) throw new Error('No records are available now. Review your filters and try again.')
      const title = reportTitles[kind]
      const metadata = [
        [data.league, data.season, divisionName || (divisionId ? 'Selected division' : 'All divisions')].join(' · '),
        audience === 'internal' ? 'Internal use only' : 'Shareable',
        ...(kind === 'schedule' ? [[status ? statuses[status] : 'All games', dates.first && 'From ' + dates.first, dates.last && 'Through ' + dates.last].filter(Boolean).join(' · ')] : []),
        ...(kind === 'player-stats' ? [[teamName, search && 'Filtered players'].filter(Boolean).join(' · ')] : []),
        `Generated ${formatGameDateTime(data.generatedAt, data.timeZone)} · ${data.timeZone}`,
      ].filter(Boolean)
      if (format === 'print') {
        await printReport(<SeasonPrint data={data} metadata={metadata} />, title, 'landscape')
      } else {
        const filename = [kind, audience, zonedDate(data.generatedAt, data.timeZone)].join('-')
        await downloadReport(format, filename, reportSheets(data), metadata)
      }
    },
    onSuccess: () => {
      if (format !== 'print') toast.success(formats[format].name + ' download started.')
      close()
    },
  })
  const busy = action.isPending
  const ready = enabled && preview.isSuccess && !preview.isFetching && preview.data.rows.length > 0
  return <DialogContent showCloseButton={!busy}
    className="max-h-[92dvh] grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto overscroll-contain p-4 sm:max-w-xl sm:p-6">
    <DialogHeader className="gap-1.5 pr-8">
      <DialogTitle className="text-lg font-semibold">{reportTitles[kind]}</DialogTitle>
      <DialogDescription className="wrap-anywhere">{league?.name} · {season?.name}
        {kind === 'schedule' && ' · ' + zone}
        {kind === 'player-stats' && ' · Totals and per-game averages'}
      </DialogDescription>
    </DialogHeader>
    <fieldset disabled={busy} className="grid min-w-0 gap-4" onChange={() => action.reset()}>
      <legend className="sr-only">Export settings</legend>
      <div className="grid grid-cols-2 gap-2">
        {(['internal', 'shareable'] as const).map(value => {
          const Icon = value === 'internal' ? LockKeyholeIcon : Share2Icon
          return <label key={value} className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 font-medium has-checked:border-foreground has-checked:bg-muted/50 has-disabled:cursor-not-allowed has-disabled:opacity-50 has-focus-visible:ring-2 has-focus-visible:ring-ring">
            <input type="radio" className="sr-only" name={group + '-audience'} value={value} checked={audience === value}
              disabled={value === 'shareable' && !canShare} onChange={() => setAudience(value)} />
            <Icon className="size-4 shrink-0" aria-hidden="true" />{value === 'internal' ? 'Internal' : 'Shareable'}
          </label>
        })}
      </div>
      <p className="-mt-2 text-xs leading-relaxed text-muted-foreground">
        {audience === 'internal' ? 'Keep this copy within your organization.' : kind === 'player-stats' ? 'Only players with download permission are included.' : 'For distribution outside your organization.'}
        {!canShare ? ' Sharing requires a published league and an active or completed season.' : ' Downloaded copies cannot be recalled.'}
      </p>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1.5 font-medium">Division
          <NativeSelect className="w-full font-normal" value={divisionId} disabled={!!teamId} onChange={e => setDivisionId(e.target.value)}>
            <option value="">All divisions</option>
            {divisions.data?.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </NativeSelect>
        </label>
        {kind === 'player-stats' && <div className="grid min-w-0 gap-1.5">
          <span className="font-medium">Team</span>
          <p className="flex min-h-9 items-center wrap-anywhere text-muted-foreground">{teamName || (teamId ? 'Selected team' : 'All teams')}{search && ' · “' + search + '”'}</p>
        </div>}
        {kind === 'schedule' && <>
          <label className="grid min-w-0 gap-1.5 font-medium">Games
            <NativeSelect className="w-full font-normal" value={status || ''} onChange={e => setStatus(e.target.value === 'scheduled' || e.target.value === 'completed' ? e.target.value : undefined)}>
              <option value="">All games</option>
              <option value="scheduled">{statuses.scheduled}</option>
              <option value="completed">{statuses.completed}</option>
            </NativeSelect>
          </label>
          <label className="grid min-w-0 gap-1.5 font-medium">From
            <Input type="date" className="font-normal" max={dates.last || '9998-12-31'} value={dates.first}
              onChange={e => setDates({ ...dates, first: e.target.value })} />
          </label>
          <label className="grid min-w-0 gap-1.5 font-medium">Through
            <Input type="date" className="font-normal" min={dates.first} max="9998-12-31" value={dates.last} aria-invalid={badDates}
              onChange={e => setDates({ ...dates, last: e.target.value })} />
          </label>
        </>}
      </div>
      {badDates ? <p role="alert" className="text-destructive">The end date must be on or after the start date.</p>
        : !enabled ? <p role="alert">Select Internal to continue.</p>
          : preview.isError ? <LoadError subject="the preview" error={preview.error} retry={() => void preview.refetch()} />
            : preview.isFetching || !preview.data ? <p role="status" className="py-4 text-center text-muted-foreground">Preparing preview…</p>
              : <Sample data={preview.data} />}
      <fieldset className="min-w-0">
        <legend className="mb-1.5 font-medium">Format</legend>
        <div className="grid grid-cols-3 gap-2">
          {(['xlsx', 'csv', 'print'] as const).map(value => {
            const { name, icon: Icon } = formats[value]
            return <label key={value} className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border px-1 py-2 text-center text-xs font-medium has-checked:border-foreground has-checked:bg-muted/50 has-focus-visible:ring-2 has-focus-visible:ring-ring sm:flex-row sm:py-2.5 sm:text-sm">
              <input type="radio" className="sr-only" name={group + '-format'} value={value} checked={format === value} onChange={() => setFormat(value)} />
              <Icon className="size-4 shrink-0" aria-hidden="true" />{name}
            </label>
          })}
        </div>
      </fieldset>
    </fieldset>
    {action.isError && <p role="alert" className="text-sm text-destructive">{action.error.message}</p>}
    <DialogFooter>
      <Button type="button" disabled={busy} variant="outline" onClick={close}>Cancel</Button>
      <Button type="button" disabled={busy || !ready} onClick={() => action.mutate()}>
        {busy ? 'Preparing report…' : format === 'print' ? 'Print / Save as PDF' : 'Download ' + formats[format].name}
      </Button>
    </DialogFooter>
  </DialogContent>
}
