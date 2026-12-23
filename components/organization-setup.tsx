'use client'

import { LegalLinks } from '@/components/legal-links'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeftIcon, ArrowRightIcon, CalendarDaysIcon, ChevronDownIcon, GlobeIcon, LockIcon, MapPinIcon, PlayIcon, PlusIcon, TrophyIcon, UsersIcon } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from 'cn'
import { LeagueForm } from '@/components/create-league-dialog'
import { DivisionsWorkspace, type Division } from '@/components/divisions-workspace'
import { CreateSeasonForm, CreateTeamForm } from '@/components/league-workspace'
import { LeagueWebsiteDialog } from '@/components/league-website-dialog'
import { OfficialForm, officialsFromList, type OfficialsList } from '@/components/officials-workspace'
import { SetupProgressBar, SetupStepMark } from '@/components/setup-progress-card'
import { VenueForm } from '@/components/venues-workspace'
import { useWorkspace } from '@/components/workspace-context'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { leagueRequest } from '@/lib/league-client'
import { isSetupStep, setupStepAfter, setupStepKeys, type OrganizationSetupData, type SetupStepKey } from '@/lib/organization-setup'
import { roleLabel } from '@/lib/official-roles'
import { useOrganizationSetup } from '@/lib/use-organization-setup'

type View = NonNullable<ReturnType<typeof useOrganizationSetup>['view']>
type Step = View['steps'][number]
type Target = SetupStepKey | 'finish'
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

// The guided setup a new owner lands on. Each step uses the same forms as the rest of the workspace.
export function OrganizationSetup() {
  const router = useRouter()
  const client = useQueryClient()
  const params = useSearchParams()
  const { organizations, organization } = useWorkspace()
  const { query, action, view } = useOrganizationSetup()
  const heading = useRef<HTMLHeadingElement>(null)
  const requested = params.get('step')
  const active: Target | null = !view ? null
    : isSetupStep(requested) ? requested
    : requested === 'finish' ? 'finish'
    : view.next ?? 'finish'
  // After a step change, move focus to the new step's heading so keyboard and screen reader users start at its top.
  const shown = useRef(active)
  useEffect(() => {
    if (shown.current === active) return
    const first = shown.current === null
    shown.current = active
    if (!first) heading.current?.focus()
  }, [active])

  if (organizations.isLoading || (!!organization && query.isPending)) return <SetupSkeleton />
  if (!organization) return <Shell><Alert><AlertTitle>Choose an organization</AlertTitle><AlertDescription><p>Select the organization you want to set up.</p><Button variant="outline" size="sm" className="mt-3" nativeButton={false} render={<Link href="/organizations" />}>Choose organization</Button></AlertDescription></Alert></Shell>
  if (query.isError || !query.data || !view || !active) return <Shell><Alert variant="destructive"><AlertTitle>Couldn’t load setup</AlertTitle><AlertDescription><p>{query.error?.message ?? 'Try again in a moment.'}</p><Button variant="outline" size="sm" className="mt-3" onClick={() => void query.refetch()}>Try again</Button></AlertDescription></Alert></Shell>

  const data = query.data
  const go = (target: Target) => router.push(`/setup?step=${target}`, { scroll: false })
  // Forms advance after their change has refreshed setup progress, so read the cache rather than this render's data.
  const advance = (from: SetupStepKey) => {
    const latest = client.getQueryData<OrganizationSetupData>(['league', `organizations/${data.organization.id}/setup`]) ?? data
    go(setupStepAfter(latest, from) ?? 'finish')
  }
  const skip = () => action.mutate('dismiss', {
    onSuccess: () => {
      toast('Setup hidden', { description: 'You can resume it from Overview.', action: { label: 'Undo', onClick: () => action.mutate('resume') } })
      router.push('/')
    },
    onError: (error) => toast.error(error.message),
  })
  const step = active === 'finish' ? null : view.steps.find((item) => item.key === active)!

  return <Shell
    title={`Set up ${data.organization.name}`}
    description={`A few steps to get ${data.league?.name ?? 'your first league'} ready for game day.`}
    action={!view.completed && <Button variant="ghost" disabled={action.isPending} onClick={skip}>Skip setup</Button>}>
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">{view.done} of {view.total} steps complete</span>
        {view.ready && <span className="text-success-ink">Ready for game day</span>}
      </div>
      <SetupProgressBar steps={view.steps} />
    </div>

    <div className="grid items-start gap-6 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-10">
      <nav aria-label="Setup steps" className="lg:sticky lg:top-20">
        <Collapsible className="rounded-xl border lg:hidden">
          <CollapsibleTrigger className="group flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <span className="min-w-0 flex-1"><span className="text-muted-foreground">{step ? `Step ${step.number} of ${view.total}` : view.ready ? 'All steps done' : `${plural(view.total - view.done, 'step', 'steps')} left`}</span>{step && <span className="font-medium"> · {step.label}</span>}</span>
            <span className="text-muted-foreground">All steps</span>
            <ChevronDownIcon aria-hidden="true" className="size-4 text-muted-foreground transition-transform duration-200 ease-out group-data-[panel-open]:rotate-180 motion-reduce:transition-none" />
          </CollapsibleTrigger>
          <CollapsibleContent className="border-t p-2"><StepList steps={view.steps} active={active} onSelect={go} /></CollapsibleContent>
        </Collapsible>
        <div className="hidden lg:block"><StepList steps={view.steps} active={active} onSelect={go} /></div>
      </nav>

      <section aria-labelledby="setup-step-title" className="min-w-0">
        {step ? <StepPanel key={step.key} step={step} total={view.total} heading={heading} data={data} view={view} onGo={go} onAdvance={advance} />
          : view.ready ? <FinishPanel key="finish" heading={heading} data={data} view={view} />
          : <RemainingPanel key="remaining" heading={heading} view={view} onGo={go} />}
      </section>
    </div>
  </Shell>
}

function Shell({ title = 'Set up your organization', description, action, children }: { title?: string; description?: string; action?: ReactNode; children: ReactNode }) {
  return <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 p-4 md:p-8">
    <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-6">
      <div className="flex min-w-0 flex-col gap-2">
        <h2 className="text-2xl font-semibold tracking-tight break-words">{title}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
    {children}
    <LegalLinks organizer />
  </main>
}

function SetupSkeleton() {
  return <Shell>
    <Skeleton className="h-1.5 w-full" />
    <div className="grid gap-10 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <div className="hidden flex-col gap-3 lg:flex">{setupStepKeys.map((key) => <Skeleton key={key} className="h-11 w-full" />)}</div>
      <Skeleton className="h-80 w-full" />
    </div>
  </Shell>
}

function StepList({ steps, active, onSelect }: { steps: Step[]; active: Target; onSelect: (target: Target) => void }) {
  return <ol className="flex flex-col">
    {steps.map((step, index) => <li key={step.key} className="relative pb-1 last:pb-0">
      {/* The line joining each step to the next turns green once the step is done. */}
      {index < steps.length - 1 && <span aria-hidden="true" className={cn('absolute top-10 -bottom-1.5 left-[25.5px] w-px transition-colors duration-300 motion-reduce:transition-none', step.done ? 'bg-success/50' : 'bg-border')} />}
      <button type="button" onClick={() => onSelect(step.key)} aria-current={step.key === active ? 'step' : undefined}
        className="relative flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left outline-none transition-colors duration-150 hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=step]:bg-muted">
        <SetupStepMark status={step.status} number={step.number} />
        <span className="flex min-w-0 flex-col pt-0.5">
          <span className={cn('text-sm font-medium', step.status === 'locked' && 'text-muted-foreground')}>{step.label}<span className="sr-only">{step.done ? ' (done)' : step.status === 'locked' ? ' (locked)' : ' (to do)'}</span></span>
          <span className="truncate text-xs text-muted-foreground">{step.done ? step.summary : step.status === 'locked' ? step.requires : step.status === 'current' ? 'Up next' : 'Not started'}</span>
        </span>
      </button>
    </li>)}
  </ol>
}

function StepPanel({ step, total, heading, data, view, onGo, onAdvance }: { step: Step; total: number; heading: React.RefObject<HTMLHeadingElement | null>; data: OrganizationSetupData; view: View; onGo: (target: Target) => void; onAdvance: (from: SetupStepKey) => void }) {
  const index = setupStepKeys.indexOf(step.key)
  const previous = index > 0 ? setupStepKeys[index - 1] : null
  const firstOpen = view.steps.find((item) => item.key === view.next)
  const body = !step.unlocked ? <Locked step={step} firstOpen={firstOpen} onGo={onGo} />
    : step.key === 'organization' ? <OrganizationStep data={data} onSaved={() => onAdvance('organization')} />
    : step.key === 'league' ? <LeagueStep data={data} onCreated={() => onAdvance('league')} />
    // Divisions start out done, so a new season goes there directly rather than to the next open step.
    : step.key === 'season' ? <SeasonStep data={data} onCreated={() => onGo('divisions')} />
    : step.key === 'divisions' ? <DivisionsStep data={data} />
    : step.key === 'venues' ? <VenuesStep data={data} />
    : step.key === 'teams' ? <TeamsStep data={data} />
    : step.key === 'schedule' ? <ScheduleStep data={data} done={step.done} />
    : <OfficialsStep data={data} />

  return <Card className="gap-0 py-0 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)]">
    <CardHeader className="gap-1.5 border-b py-5 [.border-b]:pb-5">
      <p className="text-xs font-medium text-muted-foreground">Step {step.number} of {total}</p>
      <h3 ref={heading} id="setup-step-title" tabIndex={-1} className="text-lg font-semibold tracking-tight outline-none">{step.title}</h3>
      <CardDescription>{step.description}</CardDescription>
    </CardHeader>
    <CardContent className="py-6">{body}</CardContent>
    {/* The organization step's own form continues. Elsewhere a finished step continues and an open one can be skipped. */}
    {step.key !== 'organization' && <CardFooter className="justify-between gap-2 border-t py-4 [.border-t]:pt-4">
      <Button variant="ghost" disabled={!previous} onClick={() => previous && onGo(previous)}><ArrowLeftIcon data-icon="inline-start" />Back</Button>
      {step.done ? <Button onClick={() => onAdvance(step.key)}>Continue<ArrowRightIcon data-icon="inline-end" /></Button>
        : <Button variant="ghost" onClick={() => onAdvance(step.key)}>Skip for now</Button>}
    </CardFooter>}
  </Card>
}

function Locked({ step, firstOpen, onGo }: { step: Step; firstOpen?: Step; onGo: (target: Target) => void }) {
  return <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-6">
    <span className="flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground"><LockIcon aria-hidden="true" className="size-4" /></span>
    <div className="flex flex-col gap-1"><p className="font-medium">{step.requires}.</p><p className="text-sm text-muted-foreground">This step opens once the earlier steps are done.</p></div>
    {firstOpen && <Button variant="outline" size="sm" onClick={() => onGo(firstOpen.key)}>Go to {firstOpen.label.toLowerCase()}</Button>}
  </div>
}

// A finished item: what was created and where to manage it later.
function Summary({ icon, title, detail, action }: { icon: ReactNode; title: string; detail?: ReactNode; action?: ReactNode }) {
  return <div className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center">
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground [&_svg]:size-4">{icon}</span>
      <div className="min-w-0"><p className="truncate font-medium">{title}</p>{detail && <p className="text-sm text-muted-foreground">{detail}</p>}</div>
    </div>
    {action}
  </div>
}

// Keeps the header selection on the setup league and season before opening another workspace page.
function useSyncWorkspace(data: OrganizationSetupData) {
  const { changeLeague, changeWorkspace } = useWorkspace()
  return () => {
    if (data.league && data.season) changeWorkspace(data.league.id, data.season.id)
    else if (data.league) changeLeague(data.league.id)
  }
}

function OrganizationStep({ data, onSaved }: { data: OrganizationSetupData; onSaved: () => void }) {
  const client = useQueryClient()
  const [name, setName] = useState(data.organization.name)
  const [error, setError] = useState('')
  const save = useMutation({
    mutationFn: async (value: string) => {
      if (value !== data.organization.name) await leagueRequest(`organizations/${data.organization.id}`, client, 'PATCH', { name: value })
      if (!data.state.startedAt) await leagueRequest(`organizations/${data.organization.id}/setup`, client, 'PATCH', { action: 'start' })
    },
    onSuccess: onSaved,
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = name.trim()
    if (!value) { setError('Enter an organization name.'); return }
    setError('')
    save.mutate(value)
  }
  return <form onSubmit={submit} className="flex flex-col gap-6">
    <Field data-invalid={!!error || undefined}>
      <FieldLabel htmlFor="setup-organization-name" required>Organization name</FieldLabel>
      <Input id="setup-organization-name" name="name" value={name} required maxLength={120} autoComplete="organization" disabled={save.isPending} aria-invalid={!!error || undefined} aria-describedby="setup-organization-help"
        onChange={(event) => { setName(event.target.value); setError(''); save.reset() }} />
      <FieldDescription id="setup-organization-help">Your Shotclock administrator entered this name when they invited you. You can change it any time.</FieldDescription>
    </Field>
    {(error || save.isError) && <p role="alert" className="text-sm text-destructive">{error || save.error?.message}</p>}
    <div className="flex justify-end"><Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save and continue'}</Button></div>
  </form>
}

function LeagueStep({ data, onCreated }: { data: OrganizationSetupData; onCreated: () => void }) {
  if (!data.league) return <LeagueForm organizationId={data.organization.id} onCreated={onCreated} />
  return <Summary icon={<TrophyIcon />} title={data.league.name} detail={data.league.timeZone ? data.league.timeZone.replaceAll('_', ' ') : 'Time zone not set'}
    action={<Button variant="outline" size="sm" nativeButton={false} render={<Link href="/manage/leagues" />}>Manage leagues</Button>} />
}

function SeasonStep({ data, onCreated }: { data: OrganizationSetupData; onCreated: () => void }) {
  const sync = useSyncWorkspace(data)
  if (!data.season) return <CreateSeasonForm leagueId={data.league!.id} onSaved={onCreated} />
  return <Summary icon={<CalendarDaysIcon />} title={data.season.name} detail={data.season.status === 'draft' ? 'Draft' : data.season.status === 'active' ? 'Active' : 'Completed'}
    action={<Button variant="outline" size="sm" nativeButton={false} render={<Link href="/manage/seasons" onClick={sync} />}>Manage seasons</Button>} />
}

// The season's divisions, edited with the same table and dialogs as the Divisions page.
function DivisionsStep({ data }: { data: OrganizationSetupData }) {
  const client = useQueryClient()
  const season = data.season!
  const path = `seasons/${season.id}/divisions`
  const divisions = useQuery({ queryKey: ['league', path], queryFn: () => leagueRequest<Division[]>(path, client), retry: false })
  if (divisions.isPending) return <Skeleton className="h-32 w-full" />
  if (divisions.isError) return <p role="alert" className="text-sm text-destructive">{divisions.error.message}</p>
  return <div className="flex flex-col gap-3">
    <DivisionsWorkspace season={season} divisions={divisions.data} addVariant="outline" />
    <p className="text-sm text-muted-foreground">Teams play the others in their division. Age limits are checked when players are added to rosters.</p>
  </div>
}

// Shows what's already added, with a form for one more. The form opens by itself while the list is empty.
function AddMore({ empty, label, children, form }: { empty: boolean; label: string; children: ReactNode; form: (close?: () => void) => ReactNode }) {
  const [adding, setAdding] = useState(false)
  if (empty) return form()
  return <div className="flex flex-col gap-4">
    {children}
    {adding ? <div className="rounded-lg border bg-muted/20 p-4 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150">{form(() => setAdding(false))}</div>
      : <Button variant="outline" className="self-start" onClick={() => setAdding(true)}><PlusIcon data-icon="inline-start" />{label}</Button>}
  </div>
}

function VenuesStep({ data }: { data: OrganizationSetupData }) {
  const client = useQueryClient()
  const league = data.league!
  const path = `leagues/${league.id}/venues`
  const venues = useQuery({ queryKey: ['league', path], queryFn: () => leagueRequest<{ id: string; name: string; address: string | null }[]>(path, client), retry: false })
  const [formKey, setFormKey] = useState(0)
  if (venues.isPending) return <Skeleton className="h-32 w-full" />
  const list = venues.data ?? []
  return <AddMore empty={!list.length} label="Add another venue"
    form={(close) => <VenueForm key={formKey} venue={null} leagues={[league]} initialLeague={league.id} leagueLocked onClose={close} onSaved={() => setFormKey((key) => key + 1)} onPendingChange={() => {}} />}>
    <ul className="divide-y rounded-lg border">{list.map((venue) => <li key={venue.id} className="flex items-center gap-3 px-4 py-3">
      <MapPinIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0"><p className="truncate font-medium">{venue.name}</p>{venue.address && <p className="truncate text-xs text-muted-foreground">{venue.address}</p>}</div>
    </li>)}</ul>
  </AddMore>
}

function TeamsStep({ data }: { data: OrganizationSetupData }) {
  const sync = useSyncWorkspace(data)
  const [formKey, setFormKey] = useState(0)
  const teams = data.divisions.reduce((sum, division) => sum + division.teams, 0)
  const playable = data.divisions.some((division) => division.teams >= 2)
  return <div className="flex flex-col gap-4">
    <AddMore empty={!teams} label="Add another team"
      form={(close) => <CreateTeamForm key={formKey} leagueId={data.league!.id} season={data.season!} initialDivisionId={data.divisions[0]?.id ?? ''} onClose={close} onCreated={() => setFormKey((key) => key + 1)} onPendingChange={() => {}} />}>
      <ul className="divide-y rounded-lg border">{data.divisions.map((division) => <li key={division.id} className="flex items-center justify-between gap-3 px-4 py-3">
        <span className="flex min-w-0 items-center gap-3"><UsersIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /><span className="truncate font-medium">{division.name}</span></span>
        <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{plural(division.teams, 'team', 'teams')}</span>
      </li>)}</ul>
    </AddMore>
    {teams > 0 && !playable && <p className="text-sm text-muted-foreground">Add one more team to a division so its teams can play each other.</p>}
    {teams > 0 && <Link href="/manage/teams" onClick={sync} className="self-start text-sm font-medium underline-offset-4 hover:underline">Add players to rosters</Link>}
  </div>
}

function ScheduleStep({ data, done }: { data: OrganizationSetupData; done: boolean }) {
  const router = useRouter()
  const sync = useSyncWorkspace(data)
  const open = () => { sync(); router.push('/manage/games/generate?returnTo=/setup') }
  return <div className="flex flex-col gap-5">
    <ul className="divide-y rounded-lg border">{data.divisions.map((division) => {
      const [label, tone] = division.scheduled ? ['Scheduled', 'bg-success'] : division.teams >= 2 ? ['Ready to schedule', 'bg-warning'] : [`Needs ${plural(2 - division.teams, 'more team', 'more teams')}`, 'bg-muted-foreground/40']
      return <li key={division.id} className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0"><p className="truncate font-medium">{division.name}</p><p className="text-xs text-muted-foreground">{plural(division.teams, 'team', 'teams')}</p></div>
        <span className="flex shrink-0 items-center gap-2 text-sm"><span aria-hidden="true" className={cn('size-1.5 rounded-full', tone)} />{label}</span>
      </li>
    })}</ul>
    {done
      ? <Summary icon={<CalendarDaysIcon />} title={plural(data.games, 'game scheduled', 'games scheduled')} action={<Button variant="outline" size="sm" nativeButton={false} render={<Link href="/manage/games" onClick={sync} />}>View games</Button>} />
      : <Button className="self-start" onClick={open}><CalendarDaysIcon data-icon="inline-start" />Open schedule generator</Button>}
  </div>
}

function OfficialsStep({ data }: { data: OrganizationSetupData }) {
  const client = useQueryClient()
  const league = data.league!
  const path = `leagues/${league.id}/scorekeepers`
  const list = useQuery({ queryKey: ['league', path], queryFn: () => leagueRequest<OfficialsList>(path, client), retry: false })
  const [formKey, setFormKey] = useState(0)
  if (list.isPending) return <Skeleton className="h-32 w-full" />
  const officials = list.data ? officialsFromList(list.data, list.dataUpdatedAt) : []
  const current = officials.filter((official) => !official.expired)
  return <AddMore empty={!current.length} label="Invite another official"
    form={(close) => <OfficialForm key={formKey} league={league} officials={officials} onDone={() => setFormKey((key) => key + 1)} onCancel={close} onPendingChange={() => {}} />}>
    <ul className="divide-y rounded-lg border">{current.map((official) => <li key={official.id} className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0"><p className="truncate font-medium">{official.name || official.email}</p>{official.name && <p className="truncate text-xs text-muted-foreground">{official.email}</p>}</div>
      <span className="shrink-0 text-sm text-muted-foreground">{roleLabel[official.role]} · {official.pending ? 'Invited' : 'Active'}</span>
    </li>)}</ul>
  </AddMore>
}

// The end of setup while steps are still open: what was skipped, and a way out.
function RemainingPanel({ heading, view, onGo }: { heading: React.RefObject<HTMLHeadingElement | null>; view: View; onGo: (target: Target) => void }) {
  const remaining = view.steps.filter((step) => !step.done)
  return <Card className="gap-0 py-0 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)]">
    <CardHeader className="gap-1.5 border-b py-5 [.border-b]:pb-5">
      <h3 ref={heading} id="setup-step-title" tabIndex={-1} className="text-lg font-semibold tracking-tight outline-none">{plural(remaining.length, 'step', 'steps')} left</h3>
      <CardDescription>Finish now or come back later.{view.active && ' Setup stays in the sidebar until every step is done.'}</CardDescription>
    </CardHeader>
    <CardContent className="py-6">
      <ul className="divide-y rounded-lg border">{remaining.map((step) => <li key={step.key} className="flex items-start gap-3 px-4 py-3 sm:items-center">
        <SetupStepMark status={step.status} number={step.number} />
        <div className="min-w-0 flex-1"><p className="font-medium">{step.label}</p><p className="text-sm text-muted-foreground">{step.unlocked ? step.description : `${step.requires}.`}</p></div>
        {step.unlocked && <Button variant="outline" size="sm" onClick={() => onGo(step.key)}>Open<span className="sr-only"> {step.label.toLowerCase()}</span></Button>}
      </li>)}</ul>
    </CardContent>
    <CardFooter className="justify-end border-t py-4 [.border-t]:pt-4">
      <Button nativeButton={false} render={<Link href="/" />}>Go to overview<ArrowRightIcon data-icon="inline-end" /></Button>
    </CardFooter>
  </Card>
}

function FinishPanel({ heading, data, view }: { heading: React.RefObject<HTMLHeadingElement | null>; data: OrganizationSetupData; view: View }) {
  const router = useRouter()
  const { action } = useOrganizationSetup()
  const { leagues } = useWorkspace()
  const sync = useSyncWorkspace(data)
  const [website, setWebsite] = useState(false)
  const league = leagues.data?.find((item) => item.id === data.league?.id) as { id: string; name: string; slug?: string | null; published_at?: string | null } | undefined
  const teams = data.divisions.reduce((sum, division) => sum + division.teams, 0)
  const finish = () => {
    if (view.completed) { router.push('/'); return }
    action.mutate('complete', { onSuccess: () => { toast.success(`${data.organization.name} is set up.`); router.push('/') }, onError: (error) => toast.error(error.message) })
  }
  const facts = [['League', data.league?.name], ['Season', data.season?.name], ['Venues', String(data.venues)], ['Teams', String(teams)], ['Games', String(data.games)], ['Officials', String(data.officials)]]
  const nextSteps = [
    { icon: <GlobeIcon />, title: league?.published_at ? 'League website is live' : 'Publish the league website', detail: 'Share schedules, scores and standings with players and fans.', action: <Button variant="outline" size="sm" onClick={() => setWebsite(true)}>{league?.published_at ? 'Website settings' : 'Publish'}</Button> },
    { icon: <UsersIcon />, title: 'Add players to rosters', detail: 'Rosters let scorekeepers record player statistics.', action: <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/manage/teams" onClick={sync} />}>Manage teams</Button> },
    ...(data.season?.status === 'draft' ? [{ icon: <PlayIcon />, title: 'Start the season', detail: 'Starting the season opens games for scoring.', action: <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/manage/seasons" onClick={sync} />}>Open seasons</Button> }] : []),
  ]

  return <Card className="gap-0 py-0 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)]">
    <CardHeader className="gap-3 border-b py-6 [.border-b]:pb-6">
      <SetupStepMark status="done" number={view.total} />
      <div className="flex flex-col gap-1.5">
        <h3 ref={heading} id="setup-step-title" tabIndex={-1} className="text-lg font-semibold tracking-tight outline-none">{data.organization.name} is ready</h3>
        <CardDescription>Your league has everything it needs for game day.</CardDescription>
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">{facts.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="truncate font-medium tabular-nums">{value}</dd></div>)}</dl>
    </CardHeader>
    <CardContent className="gap-3 py-6">
      <h4 className="text-sm font-medium">Recommended next <span className="font-normal text-muted-foreground">(optional)</span></h4>
      <ul className="divide-y rounded-lg border">{nextSteps.map((item) => <li key={item.title} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground [&_svg]:size-4">{item.icon}</span>
          <div className="min-w-0"><p className="font-medium">{item.title}</p><p className="text-sm text-muted-foreground">{item.detail}</p></div>
        </div>
        {item.action}
      </li>)}</ul>
    </CardContent>
    <CardFooter className="justify-end border-t py-4 [.border-t]:pt-4">
      <Button disabled={action.isPending} onClick={finish}>{action.isPending ? 'Finishing…' : 'Go to overview'}<ArrowRightIcon data-icon="inline-end" /></Button>
    </CardFooter>
    <LeagueWebsiteDialog league={website && league ? league : null} onClose={() => setWebsite(false)} />
  </Card>
}
