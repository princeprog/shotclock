'use client'

import { LegalLinks } from '@/components/legal-links'
import { useEffect, useId, useState, useSyncExternalStore, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AccessLink } from '@/components/app-providers'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { ResumeSession, useSignOut } from '@/components/session-actions'
import { withSession } from '@/lib/client-session'
import { publishSessionChange } from '@/lib/league-cache'
import { clearOrganizationSelection, saveOrganizationSelection } from '@/lib/organization-selection'
import { clearPendingInvitation, readPendingInvitation, savePendingInvitation } from '@/lib/pending-invitation'
import { markWorkspaceFresh } from '@/lib/session-freshness'
import { useAppDispatch } from '@/lib/store-hooks'
import { resetUi, selectOrganization } from '@/lib/ui-slice'

import { roleDescription, roleLabel, type OfficialRole } from '@/lib/official-roles'

type InvitationKind =
  | { type: 'onboarding' | 'transfer' }
  | { type: 'staff'; role: 'admin' }
  | { type: 'scorekeeper'; role?: OfficialRole; leagueName?: string }
type Invitation = InvitationKind & {
  organizationName: string; email: string; accountExists: boolean
  status: 'pending' | 'expired' | 'revoked' | 'accepted' | 'suspended'
}
type Accepted = InvitationKind & { organizationId?: string }

function invitationCopy(data: Invitation) {
  const { organizationName } = data
  switch (data.type) {
    case 'staff':
      return { title: `Join ${organizationName} as an admin`, description: 'You’ll help manage leagues, teams and games across this organization.' }
    case 'scorekeeper': {
      const role = data.role ?? 'scorekeeper'
      return { title: `${roleLabel[role]} for ${data.leagueName ?? organizationName}`, description: `${organizationName} · ${roleDescription[role]}` }
    }
    case 'transfer':
      return { title: `Take ownership of ${organizationName}`, description: 'Accepting transfers ownership of the organization and its leagues to your account.' }
    case 'onboarding':
      return { title: `Set up ${organizationName}`, description: 'Accept to manage this organization as its owner.' }
  }
}

const closed = {
  expired: 'This invitation has expired. Ask for a new invitation.',
  revoked: 'This invitation was cancelled. Ask for a new invitation.',
  suspended: 'This organization is suspended. You can accept the invitation once access is restored.',
  accepted: 'This invitation was already accepted.',
}
const post = (path: string, body: object) => fetch(path, {
  method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Shotclock' }, body: JSON.stringify(body),
})

async function lookup(token: string): Promise<Invitation | null> {
  const response = await post('/api/invitations/lookup', { token })
  if (response.status === 404) return null
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Couldn’t load this invitation.')
  return data
}

const noSubscription = () => () => {}
export function InvitationAccept({ signedInEmail, restoring }: { signedInEmail: string | null; restoring: boolean }) {
  const hydrated = useSyncExternalStore(noSubscription, () => true, () => false)
  const [token] = useState(() => {
    if (typeof window === 'undefined') return null
    return new URLSearchParams(window.location.hash.slice(1)).get('token') ?? readPendingInvitation()
  })
  useEffect(() => {
    if (window.location.hash) {
      if (token) savePendingInvitation(token)
      window.history.replaceState(window.history.state, '', window.location.pathname)
    }
    // Opening a second email in the same tab can be a fragment-only navigation.
    const onHashChange = () => {
      if (new URLSearchParams(window.location.hash.slice(1)).has('token')) window.location.reload()
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [token])
  if (!hydrated) return <Loading />
  const content = <InvitationDetails token={token} email={signedInEmail} />
  return restoring ? <ResumeSession>{content}</ResumeSession> : content
}

function Loading() {
  return <div role="status" aria-label="Loading invitation" className="grid gap-3"><Skeleton className="h-8 w-3/4" /><Skeleton className="h-24 w-full" /></div>
}

function InvitationDetails({ token, email }: { token: string | null; email: string | null }) {
  const router = useRouter()
  const client = useQueryClient()
  const dispatch = useAppDispatch()
  const { signOut, pending: signingOut, error: signOutError } = useSignOut('/invitations/accept')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState(false)
  // Scope the lookup to this mount without putting the token in a query key or mutation variables.
  const instance = useId()
  const invitation = useQuery({
    queryKey: ['invitation', instance], queryFn: () => lookup(token!), enabled: !!token,
    retry: false, gcTime: 0, staleTime: 0, refetchOnWindowFocus: !pending,
  })
  const data = invitation.data
  useEffect(() => {
    if (!token || (invitation.isSuccess && data?.status !== 'pending')) clearPendingInvitation()
  }, [token, invitation.isSuccess, data])

  async function accept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token || !data || pending) return
    const fields = new FormData(event.currentTarget)
    const password = fields.get('password')
    setPending(true)
    setError('')
    try {
      const response = email
        ? await withSession(client, () => post('/api/invitations/accept', { token }))
        : await post('/api/invitations/register', { token, name: fields.get('name'), password })
      const result: Accepted & { error?: string } = await response.json()
      if (!response.ok) {
        setError(result.error || 'Couldn’t accept this invitation.')
        if ([403, 404, 409, 410].includes(response.status)) void invitation.refetch()
        return
      }
      clearPendingInvitation()
      if (!email) {
        // Registration already accepted the invitation. A login failure must never repeat it.
        setCreated(true)
        const login = await post('/api/auth/login', { email: data.email, password })
        if (!login.ok) return
        publishSessionChange()
      }
      client.clear()
      dispatch(resetUi())
      clearOrganizationSelection()
      if (result.type === 'scorekeeper') router.replace('/scorekeeping')
      else if (result.organizationId) {
        saveOrganizationSelection(result.organizationId)
        dispatch(selectOrganization(result.organizationId))
        markWorkspaceFresh()
        // Transfers and staff invitations open the existing organization's Overview.
        router.replace(result.type === 'onboarding' ? '/setup' : '/')
      } else router.replace('/organizations')
      router.refresh()
    } catch { setError('Couldn’t reach Shotclock. Please try again.') }
    finally { setPending(false) }
  }

  if (created) return <div className="grid gap-4">
    <p role="status">{pending ? 'Invitation accepted. Signing in…' : 'Your account is ready and the invitation was accepted. Sign in to continue.'}</p>
    {!pending && <Button nativeButton={false} render={<Link href="/login" />}>Sign in</Button>}
  </div>
  if (token && invitation.isPending) return <Loading />
  const dismiss = <Link className="text-center text-sm underline" href={email ? '/organizations' : '/login'} onClick={() => clearPendingInvitation()}>{email ? 'Back to my account' : 'Back to sign in'}</Link>
  if (invitation.isError) return <div className="grid gap-4"><p role="alert">{invitation.error.message}</p><Button onClick={() => void invitation.refetch()}>Try again</Button>{dismiss}</div>
  if (!token || !data || data.status !== 'pending') return <div className="grid gap-4">
    <h1 className="text-2xl font-semibold">Invitation unavailable</h1>
    <p>{data && data.status !== 'pending' ? closed[data.status] : 'Open the link from your invitation email again, or ask for a new invitation.'}</p>
    <AccessLink support />
    {dismiss}
  </div>

  const wrongAccount = email && email.toLowerCase() !== data.email.toLowerCase()
  const { title, description } = invitationCopy(data)
  return <div className="flex flex-col gap-6 wrap-anywhere">
    <div className="grid gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="text-sm text-muted-foreground">{description}</p>
    </div>
    {wrongAccount ? <>
      <Alert><AlertTitle>You’re signed in as {email}</AlertTitle><AlertDescription>This invitation is for {data.email}. Sign out to continue with that address.</AlertDescription></Alert>
      {signOutError && <p role="alert">{signOutError}</p>}
      <Button disabled={signingOut} onClick={() => void signOut()}>Sign out and continue</Button>
    </> : !email && data.accountExists ? <>
      <p className="text-sm">Sign in with the verified address <strong>{data.email}</strong> to return here and accept.</p>
      <Button nativeButton={false} render={<Link href="/login" />}>Sign in to accept</Button>
      <Link className="text-sm underline" href="/resend-verification">Resend verification email</Link>
    </> : <form method="post" className="grid gap-5" onSubmit={accept}>
      {email ? <p className="text-sm">Accept as <strong>{email}</strong></p> : <>
        <Field><FieldLabel htmlFor="email">Invited email</FieldLabel><Input id="email" type="email" autoComplete="username" value={data.email} readOnly /></Field>
        <Field><FieldLabel htmlFor="name" required>Name</FieldLabel><Input id="name" name="name" autoComplete="name" required maxLength={120} pattern=".*\S.*" title="Enter your name" /></Field>
        <Field><FieldLabel htmlFor="password" required>Password</FieldLabel>
          <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} aria-describedby="password-help" />
          <FieldDescription id="password-help">Use 12 to 128 characters.</FieldDescription>
        </Field>
      </>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {email && error && <Link className="text-sm underline" href="/resend-verification">Resend verification email</Link>}
      <Button type="submit" disabled={pending}>{pending ? 'Accepting…' : email ? 'Accept invitation' : 'Create account and accept'}</Button>
    </form>}
    <LegalLinks organizer />
    {!pending && dismiss}
  </div>
}
