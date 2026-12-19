'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import type { AuthUser } from '@/lib/auth-server'
import { leagueRequest } from '@/lib/league-client'
import { websiteUrl } from '@/lib/league-website'
import type { Organization } from '@/lib/organization-selection'
import { requestKinds, requestStatuses, type PrivacyHistory } from '@/lib/privacy'
import { privacyRequest } from '@/lib/privacy-client'

type Player = { id: string; first_name: string; last_name: string }
const required = (
  <span aria-hidden className="text-destructive">
    *
  </span>
)

function PlayerFields({ userId }: { userId: string }) {
  const client = useQueryClient()
  const [organization, select] = useState('')
  const organizations = useQuery({
    queryKey: ['privacy', userId, 'organizations'],
    queryFn: () => leagueRequest<Organization[]>('organizations', client),
    gcTime: 0,
    retry: false,
  })
  const active = organizations.data?.filter((item) => !item.suspended_at) ?? []
  const allowed = active.some((item) => item.id === organization)
  const players = useQuery({
    queryKey: ['privacy', userId, 'players', organization],
    queryFn: () => leagueRequest<Player[]>('organizations/' + organization + '/players', client),
    enabled: allowed,
    gcTime: 0,
    retry: false,
  })
  const failed = organizations.isError ? organizations : players.isError ? players : null
  return (
    <>
      <div className="space-y-2">
        <label htmlFor="organization">Organization {required}</label>
        <NativeSelect
          name="organizationId"
          id="organization"
          className="w-full"
          required
          value={allowed ? organization : ''}
          onChange={(event) => select(event.target.value)}
        >
          <option value="">{organizations.isPending ? 'Loading…' : 'Choose an organization'}</option>
          {active.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </NativeSelect>
        {organizations.isSuccess && !active.length && (
          <p role="status">
            Only owners and organization admins can submit a player request. Contact the organizer through the
            channel you used to register.
          </p>
        )}
      </div>
      {allowed && (
        <div className="space-y-2">
          <label htmlFor="player">Player {required}</label>
          <NativeSelect
            key={organization}
            id="player"
            name="playerId"
            className="w-full"
            required
            defaultValue=""
          >
            <option value="">{players.isPending ? 'Loading…' : 'Choose a player'}</option>
            {players.data?.map((player) => (
              <option key={player.id} value={player.id}>
                {player.last_name}, {player.first_name} · {player.id.slice(0, 8)}
              </option>
            ))}
          </NativeSelect>
          {players.isSuccess && !players.data.length && <p role="status">No players in this organization.</p>}
        </div>
      )}
      {failed && (
        <div role="alert">
          Unable to load your selection.{' '}
          <Button type="button" variant="outline" onClick={() => void failed.refetch()}>
            Try again
          </Button>
        </div>
      )}
    </>
  )
}

export function PrivacyRequests({ user }: { user: AuthUser }) {
  const client = useQueryClient()
  const [page, setPage] = useState(1)
  const [player, setPlayer] = useState(false)
  const history = useQuery({
    queryKey: ['privacy', user.id, 'requests', page],
    queryFn: () => privacyRequest<PrivacyHistory>(client, 'requests?page=' + page, user.id),
    retry: false,
    gcTime: 0,
    staleTime: 0,
  })
  const submit = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async (form: FormData) => {
      const details = String(form.get('details') ?? '').trim()
      if (!details) throw new Error('Describe the request without including private documents.')
      if (player && (!form.get('organizationId') || !form.get('playerId')))
        throw new Error('Choose an organization and player.')
      return privacyRequest<{ id: string }>(client, 'requests', user.id, {
        details,
        kind: form.get('kind'),
        ...(player ? { organizationId: form.get('organizationId'), playerId: form.get('playerId') } : {}),
      })
    },
    onSuccess: async () => {
      setPage(1)
      setPlayer(false)
      await client.invalidateQueries({ queryKey: ['privacy', user.id, 'requests'] })
    },
  })
  return (
    <main className="space-y-8 pt-8 sm:pt-12">
      <div className="space-y-3">
        <Link href="/organizations" className="text-sm font-medium underline underline-offset-4">
          Back to Shotclock
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">Privacy requests</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Send a request for your account or relay one for a player in an organization you manage. A reviewer
          will check your identity and authority before taking action.{' '}
          <a
            href={websiteUrl() + '/legal/requests'}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4"
          >
            How verification works<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
      </div>
      <div className="grid items-start gap-10 md:grid-cols-2">
        <form
          method="post"
          aria-labelledby="request-heading"
          className="space-y-5 rounded-xl border bg-card p-5 text-sm sm:p-6"
          onChange={() => {
            if (submit.isSuccess || submit.isError) submit.reset()
          }}
          onSubmit={(event) => {
            event.preventDefault()
            const form = event.currentTarget
            if (!submit.isPending) submit.mutate(new FormData(form), { onSuccess: () => form.reset() })
          }}
        >
          <div>
            <h2 id="request-heading" className="text-lg font-semibold">
              New request
            </h2>
            <p className="mt-1 text-muted-foreground wrap-anywhere">{user.email}</p>
          </div>
          <fieldset className="min-w-0 space-y-4" disabled={submit.isPending}>
            <legend className="sr-only">Request information</legend>
            <div className="space-y-2">
              <label htmlFor="subject">Whose information? {required}</label>
              <NativeSelect
                id="subject"
                required
                className="w-full"
                value={player ? 'player' : 'account'}
                onChange={(e) => setPlayer(e.target.value === 'player')}
              >
                <option value="account">My account</option>
                <option value="player">A player in my organization</option>
              </NativeSelect>
            </div>
            {player && <PlayerFields userId={user.id} />}
            <div className="space-y-2">
              <label htmlFor="kind">Request type {required}</label>
              <NativeSelect name="kind" id="kind" className="w-full" required defaultValue="">
                <option value="">Choose a request</option>
                {Object.entries(requestKinds).map(([key, text]) => (
                  <option key={key} value={key}>
                    {text}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-2">
              <label htmlFor="details">What should we review? {required}</label>
              <p id="details-hint" className="text-xs leading-relaxed text-muted-foreground">
                Describe the record and what you want changed. Leave out passwords, ID numbers, birth dates,
                medical details and proof of guardianship. Up to 1,000 characters.
              </p>
              <Textarea
                id="details"
                name="details"
                required
                maxLength={1000}
                aria-describedby="details-hint"
                className="min-h-28 user-invalid:border-destructive"
              />
            </div>
            <Button type="submit" className="w-full">
              {submit.isPending ? 'Submitting…' : 'Submit request'}
            </Button>
          </fieldset>
          {submit.error && (
            <p role="alert" className="text-destructive">
              {submit.error.message}
            </p>
          )}
          <p role="status" className="empty:hidden">
            {submit.isSuccess && 'Request received. Check your history for updates.'}
          </p>
        </form>
        <section className="min-w-0 space-y-4" aria-labelledby="history">
          <h2 id="history" className="text-lg font-semibold">
            Your requests
          </h2>
          {history.isPending ? (
            <p role="status">Checking requests…</p>
          ) : history.isError ? (
            <div role="alert">
              Couldn’t load your requests.{' '}
              <Button variant="outline" onClick={() => void history.refetch()}>
                Try again
              </Button>
            </div>
          ) : !history.data.items.length ? (
            <p className="text-sm text-muted-foreground">You haven’t submitted a request yet.</p>
          ) : (
            <ol className="divide-y border-y">
              {history.data.items.map((item) => (
                <li key={item.id} className="space-y-2 py-5 text-sm wrap-anywhere">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-medium">{requestKinds[item.kind]}</h3>
                    <span className="rounded bg-muted px-2 py-1 text-xs font-medium">
                      {requestStatuses[item.status]}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {item.subject === 'player' ? 'Player' : 'Account'} ·{' '}
                    {new Date(item.created_at).toLocaleDateString('en-PH', { dateStyle: 'medium' })} · Ref{' '}
                    {item.id.slice(0, 8)}
                  </p>
                  <p className="whitespace-pre-wrap">{item.details}</p>
                  {item.resolution && (
                    <p className="rounded-lg bg-muted p-3 whitespace-pre-wrap">{item.resolution}</p>
                  )}
                </li>
              ))}
            </ol>
          )}
          {(page > 1 || history.data?.hasMore) && (
            <div className="flex items-center gap-3">
              <Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <span className="text-sm">Page {page}</span>
              <Button variant="outline" disabled={!history.data?.hasMore} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </div>
          )}
          <Link href="/terms" className="text-sm underline underline-offset-4">
            Review terms and privacy notice
          </Link>
        </section>
      </div>
    </main>
  )
}
