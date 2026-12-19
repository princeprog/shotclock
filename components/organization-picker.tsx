'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRightIcon, Building2Icon, PencilIcon } from 'lucide-react'
import { AccessLink } from '@/components/app-providers'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { LeagueRequestError, leagueRequest } from '@/lib/league-client'
import { organizationReturnPath, returnDestination } from '@/lib/organization-navigation'
import { roleLabel, type GamePermissions, type LeagueRole } from '@/lib/official-roles'
import { hasOfficialAssignment, organizationAccess, saveOrganizationSelection, type Organization } from '@/lib/organization-selection'
import { readPendingInvitation } from '@/lib/pending-invitation'
import { markWorkspaceFresh } from '@/lib/session-freshness'
import { useAppDispatch } from '@/lib/store-hooks'
import { selectOrganization } from '@/lib/ui-slice'

type Assignments = { leagues: { role: LeagueRole }[]; suspendedCount: number }

// Resource IDs in a link don't imply access. Check the requested game even when it's outside the games list.
function useReturnAccess(returnTo?: string) {
  const client = useQueryClient()
  const target = returnDestination(returnTo ?? null)
  const rosterId = target?.kind === 'workspace' ? target.rosterId : undefined
  const gameId = target?.kind === 'scorekeeping' ? target.gameId : undefined
  const resource = rosterId ? `season-teams/${rosterId}` : gameId ? `games/${gameId}/live` : undefined
  const check = useQuery({
    queryKey: ['league', 'return-access', resource],
    enabled: !!resource,
    retry: false, gcTime: 0, staleTime: 0,
    queryFn: async () => {
      try {
        const { organization_id, permissions } = await leagueRequest<{ organization_id?: string; permissions?: GamePermissions }>(resource!, client)
        return { organizationId: organization_id, permissions }
      } catch (error) {
        if (error instanceof LeagueRequestError && [403, 404].includes(error.status)) return null
        throw error
      }
    },
  })
  return { check, pending: !!resource && (!check.isFetchedAfterMount || check.isFetching), scoring: target?.kind === 'scorekeeping' }
}

export function OrganizationPicker({ returnTo, manage }: { returnTo?: string; manage: boolean }) {
  const router = useRouter()
  const client = useQueryClient()
  const dispatch = useAppDispatch()
  const { check, pending, scoring } = useReturnAccess(returnTo)
  const organizations = useQuery({
    queryKey: ['league', 'organizations'],
    queryFn: () => leagueRequest<Organization[]>('organizations', client),
    retry: false,
  })
  const scorekeeping = useQuery({
    queryKey: ['league', 'scorekeeping/games'],
    queryFn: () => leagueRequest<Assignments>('scorekeeping/games', client),
    retry: false,
  })
  const { active, destination, restricted } = organizationAccess(
    organizations.data ?? [], scorekeeping.isFetchedAfterMount && scorekeeping.isSuccess ? scorekeeping.data : undefined,
  )
  const failed = organizations.isError ? organizations : check.isError ? check
    : (!active.length || scoring) && scorekeeping.isError ? scorekeeping : null
  const waitingForGames = scoring && (!scorekeeping.isFetchedAfterMount || scorekeeping.isFetching)
  const ready = organizations.isFetchedAfterMount && organizations.isSuccess && !organizations.isFetching && !pending && !waitingForGames && !failed
  const auto = ready && !manage && destination === 'enter' ? active[0] : undefined
  const enter = useCallback((organization: Organization) => {
    saveOrganizationSelection(organization.id)
    markWorkspaceFresh()
    dispatch(selectOrganization(organization.id))
    router.replace(organizationReturnPath(returnTo ?? null, organization, check.data?.organizationId, window.location.hash))
  }, [dispatch, router, returnTo, check.data])

  useEffect(() => {
    if (readPendingInvitation()) { router.replace('/invitations/accept'); return }
    if (!ready) return
    const target = returnDestination(returnTo ?? null, window.location.hash)
    if (target?.kind === 'account') router.replace(target.path)
    else if (target?.kind === 'scorekeeping' && scorekeeping.data?.leagues.length) {
      router.replace(!target.gameId || check.data?.permissions?.[target.permission] ? target.path : '/scorekeeping?access=changed')
    } else if (auto) enter(auto)
    else if (destination === 'scorekeeping' && !scorekeeping.isFetching) router.replace('/scorekeeping')
  }, [router, enter, auto, ready, destination, scorekeeping.isFetching, scorekeeping.data, check.data, returnTo])

  const choosing = active.length > 0
  const waiting = !organizations.isFetchedAfterMount || pending || waitingForGames || (!manage && destination === 'enter') || destination === 'loading' || destination === 'scorekeeping'
  return <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 pt-12 pb-16 sm:px-8 sm:pt-20">
    {failed ? <Alert variant="destructive">
      <AlertTitle>Couldn’t check your access</AlertTitle>
      <AlertDescription><p>{failed.error?.message}</p><Button variant="outline" size="sm" onClick={() => void failed.refetch()}>Try again</Button></AlertDescription>
    </Alert> : waiting ? <div role="status" aria-label="Checking access" className="grid gap-3"><Skeleton className="h-9 w-56" /><Skeleton className="h-18 w-full" /></div> : <>
      <div className="flex flex-col gap-3">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{choosing ? (manage ? 'Your organizations' : 'Choose an organization') : restricted ? 'Access restricted' : 'No access yet'}</h1>
        <p className="text-muted-foreground">{choosing ? 'Select an organization to manage its leagues and seasons.'
          : restricted ? 'Your organization access is suspended. Contact support to restore access.'
          : 'This account has no organization or scorekeeping assignments.'}</p>
        {!choosing && <div><AccessLink support={restricted} /></div>}
      </div>
      {choosing && <Card className="gap-0 py-0"><CardContent className="gap-0 px-0"><ul className="divide-y">
        {active.map((organization) => <OrganizationRow key={organization.id} organization={organization} enter={enter} />)}
      </ul></CardContent></Card>}
      {choosing && restricted && <p className="text-sm text-muted-foreground">Access to some organizations is suspended. <AccessLink support /></p>}
      {scorekeeping.isFetchedAfterMount && scorekeeping.isSuccess && hasOfficialAssignment(scorekeeping.data.leagues) && <Button className="self-start" variant="outline" nativeButton={false} render={<Link href="/scorekeeping" />}>Open scorekeeping<ArrowRightIcon data-icon="inline-end" /></Button>}
    </>}
  </main>
}

function OrganizationRow({ organization, enter }: { organization: Organization; enter: (organization: Organization) => void }) {
  const client = useQueryClient()
  const [editing, setEditing] = useState(false)
  const fieldId = `rename-${organization.id}`
  const owner = organization.role === 'owner'
  const rename = useMutation({
    mutationFn: (name: string) => leagueRequest(`organizations/${organization.id}`, client, 'PATCH', { name }),
    onSuccess: () => setEditing(false),
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('name')).trim()
    if (owner && name) rename.mutate(name)
  }
  return <li>
    <div className="flex items-center gap-1 pr-3">
      <Button variant="ghost" onClick={() => enter(organization)} className="h-auto min-w-0 flex-1 justify-start gap-4 rounded-none px-5 py-4 text-left" aria-label={`Open ${organization.name}`}>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"><Building2Icon aria-hidden="true" /></span>
        <span className="flex min-w-0 flex-1 flex-col gap-1"><span className="truncate font-medium">{organization.name}</span><span className="text-xs font-normal text-muted-foreground">{roleLabel[organization.role]}</span></span>
        <ArrowRightIcon aria-hidden="true" />
      </Button>
      {owner && <Button variant="ghost" size="sm" disabled={rename.isPending} aria-expanded={editing} aria-label={`Rename ${organization.name}`} onClick={() => { setEditing(!editing); rename.reset() }}><PencilIcon />Rename</Button>}
    </div>
    {owner && editing && <form onSubmit={submit} className="flex flex-col gap-4 px-5 pb-5">
      <Field><FieldLabel htmlFor={fieldId} required>Organization name</FieldLabel>
        <Input id={fieldId} name="name" defaultValue={organization.name} maxLength={120} required pattern=".*\S.*" title="Enter an organization name" autoComplete="organization" />
        {rename.isError && <FieldError>{rename.error.message}</FieldError>}
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={rename.isPending}>{rename.isPending ? 'Saving…' : 'Save name'}</Button>
        <Button type="button" size="sm" variant="ghost" disabled={rename.isPending} onClick={() => setEditing(false)}>Cancel</Button>
      </div>
    </form>}
  </li>
}
