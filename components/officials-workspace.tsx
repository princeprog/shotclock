'use client'

import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChartColumnIcon, ClipboardPenLineIcon, MailIcon, MoreVerticalIcon, RotateCwIcon, TimerIcon, Trash2Icon, UserCheckIcon, UserCogIcon, UserPlusIcon, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { DeleteRecordDialog, type DeleteTarget } from '@/components/record-actions'
import { AnimatedTableBody, SortableHead, useTableSort } from '@/components/sortable-head'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { leagueRequest } from '@/lib/league-client'
import { officialRoles, roleDescription, roleLabel, type OfficialRole } from '@/lib/official-roles'

type Member = { role: OfficialRole; id: string; email: string; name: string | null; createdAt: string }
type Invitation = { role: OfficialRole; id: string; email: string; createdAt: string; expiresAt: string }
type League = { id: string; name: string }
// Members and pending invitations share one list. `date` is when a member joined or when an invitation expires.
export type Official = { id: string; role: OfficialRole; email: string; name: string; pending: boolean; expired: boolean; date: Date }
export type OfficialsList = { members: Member[]; invitations: Invitation[] }
type DialogState = { mode: 'invite' } | { mode: 'role'; official: Official } | null

const roleIcon: Record<OfficialRole, LucideIcon> = { scorekeeper: ClipboardPenLineIcon, statistician: ChartColumnIcon, timekeeper: TimerIcon }
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
const officialSort = {
  name: (row: Official) => (row.name || row.email).toLowerCase(),
  role: (row: Official) => officialRoles.indexOf(row.role),
  status: (row: Official) => row.pending ? (row.expired ? 2 : 1) : 0,
}

function displayName(official: Official) { return official.name || official.email }
function initials(official: Official) {
  const words = (official.name || official.email.split('@')[0]).split(/[\s._-]+/).filter(Boolean)
  return words.slice(0, 2).map((word) => Array.from(word)[0]).join('').toUpperCase()
}
function status(official: Official) {
  if (!official.pending) return { label: 'Active', tone: 'bg-emerald-600', detail: `Since ${shortDate.format(official.date)}` }
  if (official.expired) return { label: 'Expired', tone: 'bg-muted-foreground/40', detail: `Expired ${shortDate.format(official.date)}` }
  return { label: 'Invited', tone: 'bg-amber-500', detail: `Expires ${shortDate.format(official.date)}` }
}

// Active members first, then pending invitations, each alphabetically. `now` decides which invitations have expired.
export function officialsFromList(data: OfficialsList, now: number): Official[] {
  const members = data.members.map((item): Official => ({ id: item.id, role: item.role, email: item.email, name: item.name?.trim() ?? '', pending: false, expired: false, date: new Date(item.createdAt) }))
  const invitations = data.invitations.map((item): Official => ({ id: item.id, role: item.role, email: item.email, name: '', pending: true, expired: new Date(item.expiresAt).getTime() <= now, date: new Date(item.expiresAt) }))
  const byName = (a: Official, b: Official) => displayName(a).localeCompare(displayName(b))
  return [...members.sort(byName), ...invitations.sort(byName)]
}

// Owners invite people by email and give each one role across every game in the league.
export function OfficialsWorkspace({ league }: { league: League }) {
  const client = useQueryClient()
  const path = `leagues/${league.id}/scorekeepers`
  const list = useQuery({ queryKey: ['league', path], queryFn: () => leagueRequest<OfficialsList>(path, client), retry: false })
  const [dialog, setDialog] = useState<DialogState>(null)
  const [removing, setRemoving] = useState<DeleteTarget | null>(null)
  const officials = useMemo(() => list.data ? officialsFromList(list.data, list.dataUpdatedAt) : [], [list.data, list.dataUpdatedAt])
  const { sorted, sort, onSort } = useTableSort(officials, officialSort)
  const resend = useMutation({
    mutationFn: (official: Official) => leagueRequest(`leagues/${league.id}/invitations`, client, 'POST', { email: official.email, role: official.role }),
    onSuccess: (_data, official) => toast.success(`Invitation resent to ${official.email}.`),
    onError: (error) => toast.error(error.message),
  })
  const remove = (official: Official) => setRemoving(official.pending
    ? { path: `invitations/${official.id}`, title: 'Revoke invitation?', description: `The invitation link sent to ${official.email} will stop working.`, submitLabel: 'Revoke invitation', success: 'Invitation revoked.' }
    : { path: `league-members/${official.id}`, title: 'Remove official?', description: `${displayName(official)} will immediately lose access to every game in ${league.name}.`, submitLabel: 'Remove access', success: 'Official removed.' })
  const invite = () => setDialog({ mode: 'invite' })

  return <div className="flex flex-col gap-8">
    <ul aria-label="Roles" className="grid gap-2 sm:grid-cols-3 sm:gap-3">
      {officialRoles.map((role) => {
        const Icon = roleIcon[role]
        const active = officials.filter((item) => item.role === role && !item.pending).length
        const invited = officials.filter((item) => item.role === role && item.pending && !item.expired).length
        return <li key={role} className="flex flex-col gap-3 rounded-xl border bg-card p-3 text-card-foreground sm:p-4">
          <div className="flex items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><Icon aria-hidden="true" className="size-4" /></span>
            <div className="min-w-0">
              <p className="font-medium">{roleLabel[role]}</p>
              {list.isSuccess
                ? <p className="text-xs text-muted-foreground tabular-nums">{active} active{invited > 0 && ` · ${invited} invited`}</p>
                : <Skeleton className="mt-1 h-3 w-16" />}
            </div>
          </div>
          <p className="hidden text-sm text-muted-foreground sm:block">{roleDescription[role]}</p>
        </li>
      })}
    </ul>

    {list.isPending ? <div className="flex flex-col gap-3" aria-label="Loading officials"><Skeleton className="h-8 w-40 self-end" /><Skeleton className="h-48 w-full" /></div>
      : list.isError ? <Alert variant="destructive"><AlertTitle>Couldn’t load officials</AlertTitle><AlertDescription><p>{list.error.message}</p><Button variant="outline" size="sm" className="mt-3" onClick={() => void list.refetch()}>Try again</Button></AlertDescription></Alert>
      : !officials.length ? <Card><CardContent><Empty className="px-4 py-10 sm:py-14">
        <EmptyHeader><EmptyMedia variant="icon"><UserCheckIcon aria-hidden="true" /></EmptyMedia><EmptyTitle><h3>No game officials yet</h3></EmptyTitle><EmptyDescription>Invite scorekeepers, statisticians and timekeepers to run games in {league.name}.</EmptyDescription></EmptyHeader>
        <EmptyContent><Button onClick={invite}><UserPlusIcon data-icon="inline-start" />Invite official</Button></EmptyContent>
      </Empty></CardContent></Card>
      : <section aria-label="Officials" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <p className="max-w-xl text-sm text-muted-foreground">Each person has one role across every game in {league.name}. League owners always have full access.</p>
          <Button onClick={invite}><UserPlusIcon data-icon="inline-start" />Invite official</Button>
        </div>
        <Card className="gap-0 py-0"><CardContent className="px-0"><Table className="table-fixed">
          <caption className="sr-only">Game officials for {league.name}</caption>
          <TableHeader className="bg-muted/30"><TableRow>
            <SortableHead column="name" sort={sort} onSort={onSort} className="pl-5 text-muted-foreground">Official</SortableHead>
            <SortableHead column="role" sort={sort} onSort={onSort} className="hidden w-44 text-muted-foreground sm:table-cell">Role</SortableHead>
            <SortableHead column="status" sort={sort} onSort={onSort} className="hidden w-40 text-muted-foreground sm:table-cell">Status</SortableHead>
            <TableHead scope="col" className="w-16 pr-4 text-right"><span className="sr-only">Actions</span></TableHead>
          </TableRow></TableHeader>
          <AnimatedTableBody>{sorted.map((official) => {
            const Icon = roleIcon[official.role]
            const state = status(official)
            return <TableRow key={official.id} data-key={official.id}>
              <TableCell className="max-w-0 py-3 pl-5">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar aria-hidden="true">{official.pending
                    ? <AvatarFallback className="border border-dashed border-muted-foreground/40 bg-transparent text-muted-foreground"><MailIcon className="size-3.5" /></AvatarFallback>
                    : <AvatarFallback className="text-xs font-medium">{initials(official)}</AvatarFallback>}</Avatar>
                  <div className="min-w-0">
                    <p className="truncate font-medium" title={displayName(official)}>{displayName(official)}</p>
                    {official.name && <p className="truncate text-xs text-muted-foreground" title={official.email}>{official.email}</p>}
                    <p className="text-xs text-muted-foreground sm:hidden">{roleLabel[official.role]} · {state.label}</p>
                  </div>
                </div>
              </TableCell>
              <TableCell className="hidden py-3 sm:table-cell"><span className="inline-flex items-center gap-2"><Icon aria-hidden="true" className="size-4 text-muted-foreground" />{roleLabel[official.role]}</span></TableCell>
              <TableCell className="hidden py-3 sm:table-cell">
                <span className="flex items-center gap-2"><span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${state.tone}`} />{state.label}</span>
                <span className="block pl-3.5 text-xs text-muted-foreground">{state.detail}</span>
              </TableCell>
              <TableCell className="py-3 pr-4 text-right"><DropdownMenu>
                <DropdownMenuTrigger render={<Button size="icon-sm" variant="ghost" aria-label={`Actions for ${displayName(official)}`} />}><MoreVerticalIcon /></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52 max-w-[calc(100vw-2rem)]">
                  <DropdownMenuGroup>
                    <DropdownMenuItem className="py-2" onClick={() => setDialog({ mode: 'role', official })}><UserCogIcon />Change role</DropdownMenuItem>
                    {official.pending && <DropdownMenuItem className="py-2" disabled={resend.isPending} onClick={() => resend.mutate(official)}><RotateCwIcon />Resend invitation</DropdownMenuItem>}
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup><DropdownMenuItem variant="destructive" className="py-2" onClick={() => remove(official)}><Trash2Icon />{official.pending ? 'Revoke invitation' : 'Remove access'}</DropdownMenuItem></DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu></TableCell>
            </TableRow>
          })}</AnimatedTableBody>
        </Table></CardContent></Card>
      </section>}

    <OfficialDialog state={dialog} league={league} officials={officials} onClose={() => setDialog(null)} />
    <DeleteRecordDialog target={removing} onClose={() => setRemoving(null)} />
  </div>
}

function OfficialDialog({ state, league, officials, onClose }: { state: DialogState; league: League; officials: Official[]; onClose: () => void }) {
  const [pending, setPending] = useState(false)
  const official = state?.mode === 'role' ? state.official : undefined
  return <Dialog open={state !== null} onOpenChange={(open) => { if (!open && !pending) onClose() }}>
    <DialogContent showCloseButton={!pending} className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
      {state && <>
        <DialogHeader>
          <DialogTitle>{official ? 'Change role' : 'Invite an official'}</DialogTitle>
          <DialogDescription>{official
            ? `Choose what ${displayName(official)} can do in ${league.name}.`
            : `They’ll receive an email invitation to officiate games in ${league.name}.`}</DialogDescription>
        </DialogHeader>
        <OfficialForm key={official?.id ?? 'invite'} league={league} official={official} officials={officials} onDone={onClose} onCancel={onClose} onPendingChange={setPending} />
      </>}
    </DialogContent>
  </Dialog>
}

// Invites someone or changes a role. Without onCancel there is no Cancel button.
export function OfficialForm({ league, official, officials, onDone, onCancel, onPendingChange }: { league: League; official?: Official; officials: Official[]; onDone: () => void; onCancel?: () => void; onPendingChange: (pending: boolean) => void }) {
  const client = useQueryClient()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<OfficialRole | undefined>(official?.role)
  const [error, setError] = useState('')
  const save = useMutation({
    mutationFn: (next: { email: string; role: OfficialRole }) => official && !official.pending
      ? leagueRequest(`league-members/${official.id}`, client, 'PATCH', { role: next.role })
      : leagueRequest(`leagues/${league.id}/invitations`, client, 'POST', next),
    onSuccess: (_data, next) => {
      toast.success(!official ? `Invitation sent to ${next.email}.` : official.pending ? `New invitation sent to ${next.email}.` : 'Role updated.')
      onDone()
    },
    onSettled: () => onPendingChange(false),
  })
  const address = email.trim().toLowerCase()
  const existing = official ? undefined : officials.find((item) => item.email.toLowerCase() === address)
  const unchanged = !!official && role === official.role

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!role || unchanged || save.isPending) return
    if (existing && !existing.pending) { setError(`${displayName(existing)} is already an official. Change their role from the list instead.`); return }
    setError('')
    onPendingChange(true)
    save.mutate({ email: official?.email ?? email.trim(), role })
  }

  const hint = official
    ? official.pending ? 'Sends a new invitation with this role. The previous link stops working.' : 'Takes effect immediately, including during live games.'
    : existing?.pending ? 'This replaces the pending invitation for this address. The previous link stops working.' : 'Invitation links expire after 7 days.'

  return <form onSubmit={submit} className="flex flex-col gap-5">
    {!official && <Field>
      <FieldLabel htmlFor="official-email" required>Email address</FieldLabel>
      <Input id="official-email" name="email" type="email" required maxLength={320} placeholder="name@example.com" value={email} disabled={save.isPending}
        autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-invalid={!!error || undefined} aria-describedby={error ? 'official-error' : undefined}
        onChange={(event) => { setEmail(event.target.value); setError(''); save.reset() }} />
    </Field>}
    <fieldset className="flex flex-col gap-2" disabled={save.isPending}>
      <legend className="mb-2 text-sm font-medium">Role</legend>
      {officialRoles.map((value) => {
        const Icon = roleIcon[value]
        return <label key={value} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-[background-color,border-color] duration-150 ease-out hover:bg-muted/50 has-checked:border-primary has-checked:bg-primary/5 has-disabled:cursor-not-allowed has-disabled:opacity-60">
          <input type="radio" name="role" value={value} checked={role === value} required className="mt-0.5 size-4 shrink-0 accent-primary" onChange={() => { setRole(value); save.reset() }} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-sm font-medium">{roleLabel[value]}{official?.role === value && <span className="font-normal text-muted-foreground"> · Current</span>}</span>
            <span className="text-xs text-muted-foreground">{roleDescription[value]}</span>
          </span>
          <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        </label>
      })}
    </fieldset>
    <FieldDescription>{hint}</FieldDescription>
    {(error || save.isError) && <p id="official-error" role="alert" className="text-sm text-destructive">{error || save.error?.message}</p>}
    <DialogFooter>
      {onCancel && <Button type="button" variant="outline" disabled={save.isPending} onClick={onCancel}>Cancel</Button>}
      <Button type="submit" disabled={save.isPending || unchanged}>{save.isPending
        ? (official && !official.pending ? 'Saving…' : 'Sending…')
        : official ? (official.pending ? 'Send new invitation' : 'Save role') : existing?.pending ? 'Replace invitation' : 'Send invitation'}</Button>
    </DialogFooter>
  </form>
}
