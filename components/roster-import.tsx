'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  AlertCircleIcon, CheckCircle2Icon, ChevronLeftIcon, ChevronRightIcon,
  DownloadIcon, FileSpreadsheetIcon, UploadIcon,
} from 'lucide-react'
import { leagueRequest, LeagueRequestError } from '@/lib/league-client'
import type { ImportCommit, ImportReview, ImportRow, ImportSummary } from '@/lib/phase6'
import { downloadRosterTemplate, readRosterFile } from '@/lib/roster-file'
import {
  changeRow, fields, importBody, mapHeaders, readRows, reviewRows,
  type CheckedImport, type Mapping, type RowCheck, type RowStatus,
} from '@/lib/roster-import-review'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Spinner } from '@/components/ui/spinner'

type ImportProps = { seasonId: string; seasonName: string; seasonTeamId?: string; teamName?: string }
type Workbook = { filename: string; sheets: Awaited<ReturnType<typeof readRosterFile>>; sheet: number; mapping: Mapping }
type Results = ReturnType<typeof reviewRows>
type Discard = 'close' | 'remap'
const pageSize = 10

function FileStep({ single, upload, download }: {
  single: boolean
  upload: (file: File) => void
  download: (format: 'xlsx' | 'csv') => void
}) {
  const id = useId()
  return <div className="space-y-5">
    <div className="grid gap-2">
      <label htmlFor={id} className="font-medium">Roster spreadsheet</label>
      <Input id={id} type="file" accept=".xlsx,.csv" aria-describedby={id + '-hint'}
        className="h-auto cursor-pointer border-dashed bg-muted/30 p-3 text-sm file:mr-3 file:cursor-pointer file:rounded-md file:bg-primary file:px-3 file:text-primary-foreground"
        onChange={event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) upload(file)
        }} />
      <p id={id + '-hint'} className="text-xs leading-5 text-muted-foreground">
        Excel (.xlsx) or CSV, up to 5 MB. Each sheet can have 1,000 players and 64 columns. Limit each cell to 512 characters.
      </p>
    </div>
    <div className="space-y-3 border-t pt-4">
      <h3 className="font-medium">Start with a template</h3>
      <p className="text-sm text-muted-foreground">
        Put headings in the first row and one player per row below.
        {single ? ' All players will join this team.' : ' Use the registered team and division names.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {(['xlsx', 'csv'] as const).map(format =>
          <Button key={format} type="button" variant="outline" onClick={() => download(format)}>
            <DownloadIcon aria-hidden />{format === 'xlsx' ? 'Excel' : 'CSV'} template
          </Button>)}
      </div>
      <div className="rounded-lg bg-muted/50 px-3 py-2.5 text-xs leading-5">
        <p className="font-medium">Example row</p>
        <p className="text-muted-foreground">{!single && 'U18 · Hawks · '}Juan · Santos · 2010-05-12 · 23 · PG</p>
        <p className="mt-1">Use YYYY-MM-DD for dates. Jersey number and position are optional.</p>
      </div>
    </div>
  </div>
}

function MappingStep({ book, single, change, reset }: {
  book: Workbook
  single: boolean
  change: (book: Workbook) => void
  reset: () => void
}) {
  const id = useId()
  const { sheets, sheet, mapping } = book
  const { rows } = sheets[sheet]
  const headers = Array.from({ length: Math.max(...rows.map(row => row.length)) }, (_, i) => rows[0]?.[i])
  return <div className="grid min-w-0 gap-4">
    <div className="flex min-w-0 items-center gap-2 rounded-lg border px-3 py-2">
      <FileSpreadsheetIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate font-medium" title={book.filename}>{book.filename}</span>
      <Button size="sm" variant="ghost" onClick={reset}>Change file</Button>
    </div>
    {sheets.length > 1 && <div className="grid min-w-0 gap-1.5">
      <label className="font-medium" htmlFor={id}>Worksheet</label>
      <NativeSelect id={id} className="w-full min-w-0" value={sheet} onChange={event => {
        const sheet = Number(event.target.value)
        change({ ...book, sheet, mapping: mapHeaders(sheets[sheet].rows[0] ?? []) })
      }}>
        {sheets.map((item, i) => <option key={i} value={i}>{item.name}</option>)}
      </NativeSelect>
    </div>}
    <p className="text-muted-foreground">Match each field to a column. Only mapped values will be checked.</p>
    <div className="min-w-0 divide-y rounded-lg border">
      {fields(single).map(({ key, label }) => {
        const optional = key === 'jerseyNumber' || key === 'position'
        const value = mapping[key]
        const sample = value < 0 ? '' : rows.find((r, i) => i > 0 && r[value]?.trim())?.[value]
        return <div key={key} className="grid min-w-0 gap-1.5 p-3 sm:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)] sm:items-center sm:gap-3">
          <label className="font-medium" htmlFor={id + key}>{label}{optional && <span className="ml-2 text-xs font-normal text-muted-foreground sm:ml-0 sm:block">Optional</span>}</label>
          <NativeSelect id={id + key} className="w-full min-w-0" value={value} required={!optional}
            onChange={e => change({ ...book, mapping: { ...mapping, [key]: Number(e.target.value) } })}>
            <option value={-1}>{optional ? 'Skip column' : 'Choose column'}</option>
            {headers.map((name, index) => <option key={index} value={index}>{index + 1}. {name || 'Untitled'}</option>)}
          </NativeSelect>
          <span className="truncate text-xs text-muted-foreground" title={sample}>{sample && <>Example · {sample}</>}</span>
        </div>
      })}
    </div>
  </div>
}

function EditRow({ item, single, result, teams, close }: {
  item: ImportRow
  single: boolean
  result?: RowCheck
  teams: ImportReview['teams']
  close: (changed?: ImportRow) => void
}) {
  const id = useId()
  const [draft, setDraft] = useState(item)
  const samePlayer = item.firstName === draft.firstName && item.lastName === draft.lastName && item.dateOfBirth === draft.dateOfBirth
  const matches = samePlayer ? result?.matches ?? [] : []
  const options = [
    ...matches.map(({ id, name, dateOfBirth }, index) => ({
      value: id, label: `Use ${name} · ${dateOfBirth ?? 'Birth date unknown'}${matches.length > 1 ? ' (match ' + (index + 1) + ')' : ''}`,
      unavailable: dateOfBirth !== draft.dateOfBirth.trim(),
    })),
    { value: 'new', label: 'Create a separate player', unavailable: false },
  ]
  const choice = draft.playerId || (draft.createNew ? 'new' : '')
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => { form.current?.focus() }, [])
  return <form ref={form} tabIndex={-1} autoComplete="off" className="mt-3 grid scroll-mt-3 gap-4 rounded-lg border bg-background p-3" aria-label={`Edit row ${item.row}`}
    onSubmit={event => { event.preventDefault(); close(draft) }}>
    {(matches.length > 0 || choice) && <fieldset className="min-w-0" aria-describedby={id + 'profile'}>
      <legend className="mb-2 font-medium">Player match</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map(({ value, label, unavailable }) =>
          <label key={value} htmlFor={id + value} className="flex cursor-pointer items-start gap-2 rounded-md border p-3 text-sm has-checked:border-primary has-checked:bg-muted/60 has-disabled:cursor-default has-disabled:text-muted-foreground">
            <input id={id + value} type="radio" name={id + 'profile'} className="mt-0.5 size-4 shrink-0 accent-primary"
              value={value} checked={choice === value} disabled={unavailable}
              onChange={() => setDraft(changeRow(draft, value === 'new' ? { createNew: true } : { playerId: value }))} />
            <span>{label}{unavailable && <span className="mt-1 block text-xs">Birth dates must match to reuse this player.</span>}</span>
          </label>)}
      </div>
      <p id={id + 'profile'} className="mt-2 text-xs leading-5 text-muted-foreground">
        Reusing a player keeps their current profile. Only create a separate player if this is a different person.
      </p>
      {choice && <Button type="button" variant="link" size="sm" className="px-0"
        onClick={() => setDraft(changeRow(draft, { playerId: undefined, createNew: undefined }))}>Clear choice</Button>}
    </fieldset>}
    {!samePlayer && <p className="text-xs text-muted-foreground">Check the updated name and birth date for matches again.</p>}
    {!single && teams.length > 0 && <div className="grid min-w-0 gap-1.5">
      <label htmlFor={id + 'registered'} className="font-medium">Registered team</label>
      <NativeSelect className="w-full min-w-0" id={id + 'registered'} value={draft.seasonTeamId ?? ''}
        onChange={e => {
          const team = teams.find(t => t.id === e.target.value)
          setDraft(changeRow(draft, team ? { seasonTeamId: team.id, team: team.name, division: team.division } : { seasonTeamId: undefined }))
        }}>
        <option value="">Match by team and division</option>
        {teams.map(team => <option key={team.id} value={team.id}>{team.name} · {team.division}</option>)}
      </NativeSelect>
    </div>}
    <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {fields(single).map(({ key, label }) => <div key={key} className="grid min-w-0 gap-1">
        <label className="text-xs font-medium" htmlFor={id + key}>{label}</label>
        <Input id={id + key} value={draft[key]} maxLength={512}
          placeholder={key === 'dateOfBirth' ? 'YYYY-MM-DD' : key === 'position' ? 'PG, SG, SF, PF, C' : undefined}
          inputMode={key === 'jerseyNumber' ? 'numeric' : 'text'}
          onChange={event => setDraft(changeRow(draft, { [key]: event.target.value }))} />
      </div>)}
    </div>
    <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="ghost" onClick={() => close()}>Cancel</Button>
      <Button type="submit">Apply changes</Button>
    </div>
  </form>
}

const statusLabel: Record<RowStatus, string> = {
  create: 'New player', reuse: 'Use existing', skip: 'Already registered', review: 'Check match',
  error: 'Needs correction', excluded: 'Excluded', unchecked: 'Unchecked', changed: 'Check again',
}

function RowList({ single, results, teams, editing, edit, update, toggle }: {
  single: boolean
  results: Results
  teams: ImportReview['teams']
  editing?: number
  edit: (row?: number) => void
  update: (item: ImportRow) => void
  toggle: (row: number) => void
}) {
  const [filter, setFilter] = useState(results.issues ? 'issues' : 'all')
  const [page, setPage] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const excluded = results.entries.filter(e => e.status === 'excluded').length
  const visible = results.entries.filter(({ status }) => filter === 'all' ||
    (filter === 'excluded' ? status === 'excluded' : status === 'review' || status === 'error'))
  const pages = Math.ceil(visible.length / pageSize)
  const current = Math.max(0, Math.min(page, pages - 1))
  function turn(index: number) {
    setPage(index)
    heading.current?.focus()
  }

  return <div className="grid gap-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 ref={heading} tabIndex={-1} className="scroll-mt-3 font-medium tabular-nums">
        {results.entries.length - excluded} included <span className="font-normal text-muted-foreground">· {excluded} excluded</span>
      </h3>
      <NativeSelect size="sm" aria-label="Filter rows" value={filter} disabled={!!editing}
        onChange={event => { setFilter(event.target.value); setPage(0) }}>
        <option value="all">All rows ({results.entries.length})</option>
        <option value="issues">Needs attention ({results.issues})</option>
        <option value="excluded">Excluded ({excluded})</option>
      </NativeSelect>
    </div>
    <p className="text-sm text-muted-foreground" role="status">
      {results.issues ? `${results.issues} ${results.issues === 1 ? 'row needs' : 'rows need'} attention. Edit or exclude flagged rows, then check again.`
        : results.ready ? `${results.totals.created} new · ${results.totals.reused} existing · ${results.totals.skipped} already registered`
          : excluded === results.entries.length ? 'Restore at least one player to continue.'
            : 'Only included rows go to Shotclock for checking. No changes are saved until you confirm.'}
    </p>
    <ol aria-label="Roster rows" className="min-w-0 divide-y rounded-lg border empty:hidden">
      {visible.slice(current * pageSize, (current + 1) * pageSize).map(({ item, result, status }) => {
        const open = editing === item.row
        const hidden = status === 'excluded'
        const problem = status === 'review' || status === 'error'
        const name = [item.firstName, item.lastName].filter(Boolean).join(' ') || 'Missing name'
        return <li key={item.row} className="min-w-0 p-3 wrap-anywhere">
          <div className="grid items-center gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
            <div className="min-w-0 space-y-1">
              <p className="font-medium"><span className="mr-2 text-xs font-normal text-muted-foreground tabular-nums">Row {item.row}</span>{name}</p>
              <p className="text-xs leading-5 text-muted-foreground">
                {[!single && (item.team || 'Missing team'), !single && (item.division || 'Missing division'),
                  item.dateOfBirth || 'Missing birth date', item.jerseyNumber && '#' + item.jerseyNumber, item.position].filter(Boolean).join(' · ')}
              </p>
            </div>
            <Badge variant={problem ? 'destructive' : hidden ? 'outline' : 'secondary'}>{statusLabel[status]}</Badge>
            <div className="flex flex-wrap items-center gap-1">
              {!hidden && <Button type="button" variant="outline" size="sm" disabled={!!editing && !open}
                aria-expanded={open} aria-label={`Edit row ${item.row}`} onClick={() => edit(open ? undefined : item.row)}>Edit</Button>}
              <Button type="button" variant="ghost" size="sm" disabled={!!editing}
                aria-label={`${hidden ? 'Restore' : 'Exclude'} row ${item.row}`} onClick={() => toggle(item.row)}>
                {hidden ? 'Restore' : 'Exclude'}
              </Button>
            </div>
          </div>
          {problem && <p className="mt-2 text-xs leading-5 text-destructive">{result?.errors.join(' ') || 'Choose an existing player or confirm this is a different person.'}</p>}
          {open && <EditRow item={item} single={single} result={result} teams={teams}
            close={changed => {
              if (changed) update(changed)
              edit()
              heading.current?.focus()
            }} />}
        </li>
      })}
    </ol>
    {!visible.length && <p className="text-center text-muted-foreground">No rows in this view. Select All rows to see the full roster.</p>}
    {pages > 1 && <div className="flex items-center justify-between gap-2">
      <Button variant="outline" size="icon" aria-label="Previous page" disabled={!!editing || current === 0} onClick={() => turn(current - 1)}><ChevronLeftIcon /></Button>
      <span className="tabular-nums" aria-live="polite">Page {current + 1} of {pages}</span>
      <Button variant="outline" size="icon" aria-label="Next page" disabled={!!editing || current === pages - 1} onClick={() => turn(current + 1)}><ChevronRightIcon /></Button>
    </div>}
  </div>
}

function Summary({ totals, excluded, done }: { totals: ImportSummary; excluded: number; done: boolean }) {
  const counts = [
    [done ? 'Players created' : 'Create new players', totals.created],
    [done ? 'Existing players registered' : 'Register existing players', totals.reused],
    [done ? 'Already registered' : 'Skip existing registrations', totals.skipped],
    ['Excluded from import', excluded],
  ] as const
  return <div className="space-y-4">
    {done && <p className="flex items-center gap-2 font-medium"><CheckCircle2Icon className="size-5" aria-hidden />Import complete</p>}
    <dl className="divide-y rounded-lg border">
      {counts.map(([label, count]) => <div key={label} className="flex items-center justify-between gap-3 px-4 py-3">
        <dt className="text-muted-foreground">{label}</dt><dd className="font-medium tabular-nums">{count}</dd>
      </div>)}
    </dl>
    <p className="text-sm text-muted-foreground">{done ? 'Existing player profiles were kept unchanged.' :
      'Existing player details will stay unchanged. This import does not grant permission to publish player information.'}</p>
  </div>
}

function DiscardDialog({ reason, uncertain, cancel, proceed }: {
  reason: Discard; uncertain: boolean; cancel: () => void; proceed: () => void
}) {
  return <AlertDialog open onOpenChange={open => { if (!open) cancel() }}>
    <AlertDialogContent className="max-w-[calc(100%-2rem)]! sm:max-w-md!">
      <AlertDialogHeader>
        <AlertDialogTitle>{uncertain ? 'Leave without confirming the result?' : 'Discard reviewed rows?'}</AlertDialogTitle>
        <AlertDialogDescription>
          {uncertain ? 'Shotclock may have saved this import. Retry here to check the result safely, or review your rosters before importing again.'
            : 'Your row edits, match choices and exclusions will be lost. The original spreadsheet will stay unchanged.'}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel autoFocus>Keep working</AlertDialogCancel>
        <AlertDialogAction variant="destructive" onClick={proceed}>
          {reason === 'remap' ? 'Remap columns' : uncertain ? 'Leave import' : 'Discard import'}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
}

export function RosterImport(props: ImportProps) {
  return <ImportDialog key={props.seasonId + '/' + (props.seasonTeamId ?? '')} {...props} />
}

function ImportDialog({ seasonId, seasonTeamId, teamName, seasonName }: ImportProps) {
  const client = useQueryClient()
  const single = !!seasonTeamId
  const label = single ? 'Import players' : 'Import rosters'
  const path = `seasons/${seasonId}/roster-imports`
  const [open, setOpen] = useState(false)
  const [book, setBook] = useState<Workbook>()
  const [rows, setRows] = useState<ImportRow[]>([])
  const [excluded, setExcluded] = useState(new Set<number>())
  const [checked, setChecked] = useState<CheckedImport>()
  const [editing, setEditing] = useState<number>()
  const [commit, setCommit] = useState<ImportCommit>()
  const [saved, setSaved] = useState<ImportSummary>()
  const [uncertain, setUncertain] = useState(false)
  const [discard, setDiscard] = useState<Discard>()
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const title = useRef<HTMLHeadingElement>(null)
  const stepTitle = useRef<HTMLHeadingElement>(null)
  const alert = useRef<HTMLDivElement>(null)
  const results = reviewRows(rows, excluded, checked)
  const step = saved ? 'Results' : commit ? 'Confirm import' : rows.length ? 'Review rows' : book ? 'Match columns' : 'Choose file'
  const inReview = !!rows.length && !commit && !saved

  useEffect(() => {
    if (open) (error ? alert : stepTitle).current?.focus()
  }, [open, step, checked?.review, error])

  function resetReview() {
    setRows([])
    setExcluded(new Set())
    setChecked(undefined)
    setEditing(undefined)
    setCommit(undefined)
    setSaved(undefined)
    setError('')
    setUncertain(false)
    setDiscard(undefined)
  }

  function invalidateReview() {
    setError('')
    if (checked && !checked.stale) setChecked({ ...checked, stale: true })
  }

  async function run(message: string, work: () => Promise<void>) {
    if (pending) return
    setPending(message)
    setError('')
    try {
      await work()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to complete this step. Try again.')
    } finally {
      setPending('')
    }
  }

  async function upload(file: File) {
    const sheets = await readRosterFile(file)
    if (!sheets.length) throw new Error('No worksheets found. Choose a file with a header row and player data.')
    setBook({ filename: file.name, sheets, sheet: 0, mapping: mapHeaders(sheets[0].rows[0] ?? []) })
  }

  async function preview() {
    const body = importBody(rows, excluded, seasonTeamId)
    const review = await leagueRequest<ImportReview>(path + '/preview', client, 'POST', body, { signal: AbortSignal.timeout(60000) })
    if (!review.revision || !Array.isArray(review.rows) || review.rows.length !== body.rows.length) {
      throw new Error('Shotclock could not check every row. Try checking again.')
    }
    setChecked({ review, body })
  }

  async function submit(request: ImportCommit) {
    try {
      const summary = await leagueRequest<ImportSummary>(path, client, 'POST', request, { signal: AbortSignal.timeout(60000) })
      if (![summary.created, summary.reused, summary.skipped].every(Number.isInteger)) throw new Error()
      setSaved(summary)
    } catch (reason) {
      if (reason instanceof LeagueRequestError && reason.status === 409) {
        setCommit(undefined)
        setUncertain(false)
        invalidateReview()
        await preview()
        setError('The roster changed. Review the updated checks before confirming again.')
      } else if (!(reason instanceof LeagueRequestError) || reason.status >= 500) {
        // A lost acknowledgement can follow a successful transaction. Keep the
        // exact same body and UUID for retries, even after a second failed retry.
        setUncertain(true)
        setError('The result could not be confirmed. Retry this import to check the result without adding players twice.')
      } else throw reason
    }
  }

  function continueReview() {
    if (!results.current) return run('Checking rows', preview)
    if (!results.ready || !checked) return
    setError('')
    setCommit({ ...checked.body, revision: checked.review.revision, requestId: crypto.randomUUID() })
  }

  return <Dialog open={open} onOpenChange={next => {
    if (pending) return
    if (!next && rows.length && !saved) setDiscard('close')
    else setOpen(next)
  }} onOpenChangeComplete={next => {
    if (!next) { setBook(undefined); resetReview() }
  }}>
    <DialogTrigger render={<Button type="button" variant="outline" />}>
      <UploadIcon aria-hidden data-icon="inline-start" />{label}
    </DialogTrigger>
    <DialogContent initialFocus={title} showCloseButton={!pending}
      className={`flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 ${inReview ? 'sm:max-w-[min(52rem,100%-2rem)]' : book && !commit ? 'sm:max-w-[min(42rem,100%-2rem)]' : 'sm:max-w-lg'}`}>
      <DialogHeader className="gap-1 border-b px-4 py-4 pr-12 sm:px-6 sm:pr-14">
        <DialogTitle ref={title} tabIndex={-1} className="text-base leading-6">{label}</DialogTitle>
        <DialogDescription className="line-clamp-2 wrap-anywhere">{[teamName, seasonName].filter(Boolean).join(' · ')}</DialogDescription>
      </DialogHeader>
      <div key={step} className="min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 ref={stepTitle} tabIndex={-1} className="scroll-mt-4 font-medium">{step}</h3>
          {!saved && <span className="text-xs text-muted-foreground tabular-nums">Step {commit ? 4 : rows.length ? 3 : book ? 2 : 1} of 4</span>}
        </div>
        {error && <div ref={alert} tabIndex={-1} className="mb-4 scroll-mt-4 wrap-anywhere">
          <Alert variant="destructive"><AlertCircleIcon aria-hidden /><AlertDescription>{error}</AlertDescription></Alert>
        </div>}
        <fieldset disabled={!!pending} className="min-w-0">
          {saved || commit ? <Summary totals={saved ?? results.totals} excluded={excluded.size} done={!!saved} />
            : inReview ? <RowList key={checked?.review.revision ?? 'local'}
              single={single} results={results} teams={checked?.review.teams ?? []} editing={editing} edit={setEditing}
              update={changed => {
                setRows(rows.map(row => row.row === changed.row ? changed : row))
                invalidateReview()
              }}
              toggle={row => {
                const next = new Set(excluded)
                if (next.has(row)) next.delete(row)
                else next.add(row)
                setExcluded(next)
                invalidateReview()
              }} />
              : book ? <MappingStep book={book} single={single} change={next => { setError(''); setBook(next) }}
                reset={() => { setError(''); setBook(undefined) }} />
                : <FileStep single={single} upload={file => run('Reading file', () => upload(file))}
                  download={format => run('Preparing template', () => downloadRosterTemplate(format, single))} />}
        </fieldset>
      </div>
      <DialogFooter className="flex-row flex-wrap items-center justify-end border-t px-4 py-3 sm:px-6">
        {pending ? <span role="status" className="flex h-9 items-center gap-2"><Spinner />{pending}…</span>
          : saved ? <DialogClose render={<Button />}>Done</DialogClose>
            : commit ? <>
              {!uncertain && <Button variant="outline" onClick={() => { setCommit(undefined); setError('') }}>Back</Button>}
              <Button onClick={() => run('Saving import', () => submit(commit))}>{uncertain ? 'Retry import' : 'Confirm import'}</Button>
            </> : inReview ? <>
              <Button variant="outline" disabled={!!editing} onClick={() => setDiscard('remap')}>Back</Button>
              <Button disabled={!!editing || excluded.size === rows.length || (results.current && !results.ready)}
                onClick={continueReview}>{results.ready ? 'Continue' : checked ? 'Check again' : 'Check rows'}</Button>
            </> : book ? <Button onClick={() => run('Preparing rows', async () => {
              setRows(readRows(book.sheets[book.sheet].rows, book.mapping, single))
            })}>Review rows</Button>
              : <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>}
      </DialogFooter>
      {discard && <DiscardDialog reason={discard} uncertain={uncertain} cancel={() => setDiscard(undefined)}
        proceed={() => {
          if (discard === 'close') { setDiscard(undefined); setOpen(false) }
          else resetReview()
        }} />}
    </DialogContent>
  </Dialog>
}
