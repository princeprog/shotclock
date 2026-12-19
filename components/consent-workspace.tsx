'use client'

import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { SearchIcon, UsersIcon } from 'lucide-react'
import { toast } from 'sonner'
import { DataPagination } from '@/components/data-pagination'
import { LoadError } from '@/components/organization-management'
import { useWorkspace } from '@/components/workspace-context'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatGameDateTime } from '@/lib/league-time'
import { canApproveReports, consentQuery, consentStatus, publicationFields, recordData, saveConsent, withdrawConsent, type ConsentPlayer } from '@/lib/publication-consent'

export function ConsentWorkspace() {
  const { organizations, organization, leagues, league, seasons, season } = useWorkspace()
  const problem = [organizations, leagues, seasons].find(query => query.isError)
  let content: ReactNode
  if (problem?.error) {
    content = <LoadError subject="the workspace" error={problem.error} retry={() => void problem.refetch()} />
  } else if (organizations.isLoading || leagues.isLoading || seasons.isLoading) {
    content = <Skeleton className="h-48 w-full" />
  } else if (!organization || organization.suspended_at || !['owner', 'admin'].includes(organization.role)) {
    content = <Alert>
      <AlertTitle>Choose an organization you manage</AlertTitle>
      <AlertDescription><Link className="underline" href="/organizations">Choose organization</Link></AlertDescription>
    </Alert>
  } else if (!league || !season) {
    content = <Alert>
      <AlertTitle>Choose a league and season to manage consent</AlertTitle>
      <AlertDescription><Link className="underline" href={league ? '/manage/seasons' : '/manage/leagues'}>{league ? 'Manage seasons' : 'Manage leagues'}</Link></AlertDescription>
    </Alert>
  } else {
    content = <SeasonConsents key={season.id} seasonId={season.id} scope={`${league.name} · ${season.name}`} zone={league.time_zone || 'UTC'} />
  }
  return <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 p-4 md:p-8">
    <div className="flex flex-col gap-2 border-b pb-6">
      <h2 className="text-2xl font-semibold tracking-tight">Publication consent</h2>
      <p className="max-w-3xl text-sm text-muted-foreground">Record permission for the public website and venue scoreboard. Shareable reports require a separate choice. To change an active permission, withdraw it and record fresh evidence.</p>
    </div>
    {content}
  </main>
}

type SeasonProps = { seasonId: string; scope: string; zone: string }

function SeasonConsents({ seasonId, scope, zone }: SeasonProps) {
  const client = useQueryClient()
  const list = useQuery(consentQuery(client, seasonId))
  const [search, setSearch] = useState('')
  const [activeOnly, setActiveOnly] = useState(false)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  if (list.isPending) return <div role="status" aria-label="Loading consent records"><Skeleton className="h-64 w-full" /></div>
  if (list.isError) return <LoadError subject="consent records" error={list.error} retry={() => void list.refetch()} />
  const { today, players } = list.data
  if (!players.length) return <Empty className="border">
    <EmptyHeader>
      <EmptyMedia variant="icon"><UsersIcon aria-hidden="true" /></EmptyMedia>
      <EmptyTitle>No eligible players</EmptyTitle>
      <EmptyDescription>Players on eligible rosters for {scope} appear here.</EmptyDescription>
    </EmptyHeader>
    <Button nativeButton={false} render={<Link href="/manage/teams" />} variant="outline">Teams &amp; rosters</Button>
  </Empty>

  // Search stays in this season's roster so identifying text never enters URLs.
  const term = search.trim().toLowerCase()
  const matches = players.filter(p => (!activeOnly || consentStatus(p, list.dataUpdatedAt) === 'Active')
    && (p.name.toLowerCase().includes(term) || p.team.toLowerCase().includes(term)))
  const totalPages = Math.max(1, Math.ceil(matches.length / pageSize))
  const current = Math.min(page, totalPages)
  const rows = matches.slice((current - 1) * pageSize, current * pageSize)
  return <section className="flex min-w-0 flex-col gap-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="font-medium wrap-anywhere">{scope}</h3>
      <search className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 sm:w-auto">
        <div className="relative min-w-0 flex-1 sm:w-64">
          <label htmlFor="consent-search" className="sr-only">Search by player or team</label>
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input id="consent-search" name="search" type="search" placeholder="Search by player or team" className="pl-9"
            autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            value={search} onChange={event => { setSearch(event.target.value); setPage(1) }} />
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm" htmlFor="consent-active">
          <input id="consent-active" name="active" type="checkbox" className="size-4 accent-primary" checked={activeOnly}
            onChange={event => { setActiveOnly(event.target.checked); setPage(1) }} />
          Active only
        </label>
      </search>
    </div>
    {!rows.length ? <Empty className="border">
      <EmptyHeader><EmptyTitle>No matching players</EmptyTitle></EmptyHeader>
      <Button variant="outline" onClick={() => { setSearch(''); setActiveOnly(false); setPage(1) }}>Clear filters</Button>
    </Empty> : <div className="overflow-hidden rounded-xl border bg-card text-card-foreground">
      <div role="region" aria-label="Player consent records" tabIndex={0} className="relative overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2">
        <table className="w-full text-left text-sm md:min-w-[43rem]">
          <caption className="sr-only">Publication consent for {scope}. Times in {zone}.</caption>
          <thead className="max-md:sr-only border-b bg-muted/50 text-muted-foreground">
            <tr>{['Player', 'Consent', 'Approved fields', 'Expires', 'Action'].map(label =>
              <th key={label} scope="col" className="sticky top-0 px-4 py-3 font-medium last:text-right">{label}</th>)}</tr>
          </thead>
          <tbody className="divide-y">
            {rows.map(player => {
              const status = consentStatus(player, list.dataUpdatedAt)
              const active = status === 'Active'
              return <tr key={player.playerId} className="max-md:grid max-md:grid-cols-2 max-md:gap-x-2 max-md:gap-y-3 max-md:p-4">
                <th scope="row" className="bg-card font-medium wrap-anywhere md:sticky md:left-0 md:max-w-56 md:min-w-36 md:px-4 md:py-3">
                  {player.name}
                  <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{player.team}</span>
                </th>
                <td className="max-md:text-right md:px-4 md:py-3"><Badge variant={active ? 'secondary' : 'outline'}>{status}</Badge>
                  {player.needsGuardian && !active && <p className="mt-1 text-xs text-muted-foreground">Guardian required</p>}
                </td>
                <td className="col-span-2 md:max-w-56 md:px-4 md:py-3">
                  <span aria-hidden className="mr-2 text-muted-foreground md:hidden">Approved fields</span>
                  {active && player.approvedFields ? player.approvedFields.map(key => publicationFields[key]).join(', ') : 'None'}
                  {active && <span className="mt-1 block text-xs font-medium text-muted-foreground">
                    {player.allowDownloads ? 'Shareable reports allowed' : 'Shareable reports off'}
                  </span>}
                </td>
                <td className="col-span-2 tabular-nums md:px-4 md:py-3"><span aria-hidden className="mr-2 text-muted-foreground md:hidden">Expires</span>{player.expiresAt && !player.withdrawnAt
                  ? <time dateTime={player.expiresAt}>{formatGameDateTime(player.expiresAt, zone)}</time> : '—'}</td>
                <td className="col-span-2 text-right md:px-4 md:py-3">
                  <ConsentAction key={player.consentId + status} player={player} active={active} seasonId={seasonId} today={today} scope={scope} zone={zone} />
                </td>
              </tr>
            })}
          </tbody>
        </table>
      </div>
      {matches.length > 10 && <div className="[&_nav]:flex-wrap">
        <DataPagination meta={{ page: current, pageSize, total: matches.length, totalPages }} onPageChange={setPage}
          onPageSizeChange={size => { setPageSize(size); setPage(1) }} />
      </div>}
    </div>}
    <p className="text-xs text-muted-foreground">All times in {zone}. Consent applies only to the selected league and season.</p>
  </section>
}

type ActionProps = SeasonProps & { player: ConsentPlayer; active: boolean; today: string }

function ConsentAction({ player, active, today, seasonId, scope, zone }: ActionProps) {
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const [issue, setIssue] = useState('')
  const [invalidField, setInvalidField] = useState('')
  const errorId = useId()
  const cancel = useRef<HTMLButtonElement>(null)
  const action = active ? 'Withdraw' : 'Record consent'
  const mutation = useMutation({
    gcTime: 0,
    mutationFn: async (form: FormData) => {
      if (active && player.consentId) await withdrawConsent(client, player.consentId)
      else await saveConsent(client, seasonId, recordData(player, form, zone, Date.now()))
    },
    onSuccess: () => {
      setOpen(false)
      toast.success(active ? 'Consent withdrawn.' : 'Consent recorded.')
    },
    onError: error => setIssue(error.message),
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (mutation.isPending) return
    const form = new FormData(event.currentTarget)
    if (!active && !form.has('approvedFields')) {
      setInvalidField('approvedFields')
      setIssue('Select at least one approved field.')
      event.currentTarget.querySelector<HTMLInputElement>('[name="approvedFields"]')?.focus()
      return
    }
    mutation.mutate(form)
  }
  function clearIssue() {
    setIssue('')
    setInvalidField('')
  }
  function validateInput(input: EventTarget) {
    if (!(input instanceof HTMLInputElement)) return
    const form = input.form
    requestAnimationFrame(() => {
      if (!form?.isConnected) return
      const first = form.querySelector<HTMLInputElement>('input:user-invalid')
      if (first) {
        setInvalidField(first.name)
        setIssue(first.validationMessage)
      }
    })
  }
  return <Dialog open={open} onOpenChange={next => { if (!mutation.isPending) { clearIssue(); setOpen(next) } }}>
    <DialogTrigger render={<Button variant="outline" className="relative min-h-11 max-md:w-full md:min-h-9" />}>
      {action}<span className="sr-only"> for {player.name}</span>
    </DialogTrigger>
    <DialogContent initialFocus={active ? cancel : undefined} className="max-h-[90dvh] grid-cols-1 overflow-y-auto max-sm:px-4 sm:max-w-lg" showCloseButton={!mutation.isPending}>
      <DialogHeader>
        <DialogTitle className="pr-8 leading-snug">{active ? 'Withdraw consent?' : 'Record publication consent'}</DialogTitle>
        <DialogDescription className="wrap-anywhere">{player.name} · {player.team}<br />{scope}</DialogDescription>
      </DialogHeader>
      <form method="post" onSubmit={submit} onInput={clearIssue}
        onBlur={event => validateInput(event.target)} onInvalid={event => validateInput(event.target)}
        className="flex flex-col gap-5 text-left">
        {active ? <>
          <p>Withdrawing consent hides this player’s details from public results, live updates, venue scoreboards and future shareable reports for this season. Team scores stay the same.</p>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-lg bg-muted p-4 wrap-anywhere">
            <dt>Consent date</dt><dd>{player.consentDate}</dd>
            <dt>Given by</dt><dd>{player.authority === 'adult' ? 'Adult player' : 'Guardian'}</dd>
            <dt>Reference</dt><dd>{player.evidenceReference}</dd>
            <dt>Shareable reports</dt><dd>{player.allowDownloads ? 'Allowed' : 'Off'}</dd>
          </dl>
          <p className="text-sm text-muted-foreground">You cannot recall downloaded or printed copies. To change permissions, record new consent with fresh evidence after withdrawal.</p>
        </> : <ConsentFields today={today} zone={zone} needsGuardian={player.needsGuardian} invalid={invalidField} errorId={errorId} />}
        {issue && <p role="alert" id={errorId} className="text-sm text-destructive">{issue}</p>}
        <DialogFooter>
          <Button ref={cancel} type="button" variant="outline" disabled={mutation.isPending} onClick={() => setOpen(false)}>Cancel</Button>
          <Button type="submit" variant={active ? 'destructive' : 'default'} disabled={mutation.isPending}>
            {mutation.isPending ? 'Saving…' : active ? 'Withdraw consent' : 'Record consent'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}

function ConsentFields({ today, zone, needsGuardian, invalid, errorId }: {
  today: string; zone: string; needsGuardian: boolean; invalid: string; errorId: string
}) {
  const id = useId()
  const [reports, setReports] = useState<'unavailable' | 'off' | 'allowed'>('unavailable')
  function updateReportChoice(form: HTMLFormElement | null) {
    if (!form) return
    const eligible = canApproveReports(new FormData(form).getAll('approvedFields'))
    // Removing a prerequisite revokes the selection, even if that field is checked again.
    setReports(current => !eligible ? 'unavailable' : current === 'allowed' ? 'allowed' : 'off')
  }
  const feedback = (name: string, hint?: string) => ({
    'aria-invalid': invalid === name,
    'aria-describedby': [hint, invalid === name && errorId].filter(Boolean).join(' ') || undefined,
  })
  return <>
    <p className="text-sm text-muted-foreground">Use the permission already on file. Fields marked * are required.</p>
    <FieldSet className="gap-1">
      <FieldLegend required variant="label" className="mb-0">Given by</FieldLegend>
      <div className="flex flex-wrap gap-x-5">
        {(['adult', 'guardian'] as const).map(value => <label key={value} htmlFor={id + value} className="flex min-h-11 items-center gap-2 has-disabled:opacity-50">
          <input required type="radio" name="authority" {...feedback('authority')} id={id + value} value={value} disabled={needsGuardian && value === 'adult'} className="size-4 accent-primary" />
          {value === 'adult' ? 'Adult player' : 'Parent or guardian'}
        </label>)}
      </div>
      <FieldDescription>A guardian must give consent for players under 18 on the consent date or when age is unknown.</FieldDescription>
    </FieldSet>
    <Field>
      <FieldLabel htmlFor={id + 'signed'} required>Consent date</FieldLabel>
      <Input id={id + 'signed'} name="consentDate" {...feedback('consentDate')} type="date" required max={today} />
    </Field>
    <FieldSet className="gap-1">
      <FieldLegend required variant="label" className="mb-1">Approved fields</FieldLegend>
      <FieldDescription>Select only the fields covered by the record. Player stats require a name on the website and a jersey number on venue screens. Named plays also require play attribution.</FieldDescription>
      <div className="grid sm:grid-cols-2">
        {Object.entries(publicationFields).map(([key, label]) => <label key={key} htmlFor={id + key} className="flex min-h-11 items-center gap-2">
          <input type="checkbox" id={id + key} name="approvedFields" {...feedback('approvedFields')} value={key} className="size-4 accent-primary"
            onChange={event => updateReportChoice(event.currentTarget.form)} />
          {label}
        </label>)}
      </div>
    </FieldSet>
    <div className="rounded-lg border bg-muted/30 px-3 pb-3">
      <label htmlFor={id + 'reports'} className="flex min-h-11 items-center gap-2 text-sm font-medium has-disabled:text-muted-foreground">
        <input id={id + 'reports'} type="checkbox" name="allowDownloads" value="true" className="size-4 shrink-0 accent-primary"
          checked={reports === 'allowed'} disabled={reports === 'unavailable'} aria-describedby={id + 'reports-help'}
          onChange={event => setReports(event.currentTarget.checked ? 'allowed' : 'off')} />
        Allow downloadable reports
      </label>
      <FieldDescription id={id + 'reports-help'}>
        Only select this if the signed record separately allows sharing the player’s name and game statistics in reports. Downloaded and printed copies cannot be recalled.
      </FieldDescription>
      {reports === 'unavailable' && <p className="mt-2 text-xs font-medium">Requires Player name and Game statistics.</p>}
    </div>
    <Field>
      <FieldLabel htmlFor={id + 'reference'} required>Evidence reference</FieldLabel>
      <FieldDescription id={id + 'hint'}>Enter a record code only. Keep documents, names and contact details out of this field.</FieldDescription>
      <Input id={id + 'reference'} {...feedback('evidenceReference', id + 'hint')} name="evidenceReference" required maxLength={120}
        autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
    </Field>
    <Field>
      <FieldLabel htmlFor={id + 'expiry'} required>Expires ({zone})</FieldLabel>
      <Input id={id + 'expiry'} name="expiry" {...feedback('expiry')} type="datetime-local" required />
    </Field>
  </>
}
