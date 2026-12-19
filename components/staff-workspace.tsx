'use client'

import { useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MailIcon, RotateCwIcon, UserCogIcon, UserPlusIcon } from 'lucide-react'
import { toast } from 'sonner'
import { LoadError, OrganizationManagement } from '@/components/organization-management'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { removeStaffAccess, sendStaffInvitation, staffQuery, type InvitationRequest, type StaffRemoval } from '@/lib/organization-management'
import type { Organization } from '@/lib/organization-selection'

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const deliveryLabel = { pending: 'Delivery pending', sent: 'Email sent', failed: 'Delivery failed' }

export function StaffWorkspace() {
  return <OrganizationManagement section="staff" content={StaffList} />
}

function StaffList({ organization }: { organization: Organization }) {
  const client = useQueryClient()
  const { id } = organization
  const staff = useQuery(staffQuery(client, id))
  const [removing, setRemoving] = useState<StaffRemoval | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const emailInput = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const invite = useMutation({
    mutationFn: (request: InvitationRequest) => sendStaffInvitation(client, id, request),
    onSuccess: ({ deliveryStatus }, { email, invitationId }) => {
      if (!invitationId && emailInput.current) emailInput.current.value = ''
      if (deliveryStatus === 'failed') toast.error(`The email to ${email} failed. Resend it from Invitations.`)
      else if (deliveryStatus === 'pending') toast(`Email delivery pending for ${email}.`)
      else toast.success(`Invitation sent to ${email}.`)
    },
    onError: (error, { invitationId }) => {
      if (invitationId) toast.error(error.message)
      else setError(error.message)
    },
  })
  const remove = useMutation({
    mutationFn: (target: StaffRemoval) => removeStaffAccess(client, id, target),
    onSuccess: (_, target) => {
      toast.success(target.kind === 'invitation' ? 'Invitation revoked.' : 'Admin access removed.')
      setConfirmOpen(false)
      setError('')
    },
  })

  if (staff.isPending) return <div role="status" aria-label="Loading staff" className="flex flex-col gap-4">
    <Skeleton className="h-16 w-full max-w-lg" /><Skeleton className="h-48 w-full" />
  </div>
  if (staff.isError) return <LoadError subject="staff" error={staff.error} retry={() => void staff.refetch()} />
  const { members, invitations } = staff.data
  const revoking = removing?.kind === 'invitation'

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = emailInput.current
    if (!input || invite.isPending) return
    const email = input.value.trim()
    const matches = (item: { email: string }) => item.email.toLowerCase() === email.toLowerCase()
    const isMember = members.some(matches)
    if (isMember || invitations.some(matches)) {
      setError(isMember ? 'This person is already an admin.' : 'This email already has an invitation. Resend it from Invitations.')
      input.focus()
      return
    }
    setError('')
    invite.mutate({ email })
  }

  function confirmRemoval(kind: StaffRemoval['kind'], { id, email }: { id: string; email: string }) {
    remove.reset()
    setRemoving({ kind, id, email })
    setConfirmOpen(true)
  }

  return <>
    <form method="post" onSubmit={submit} className="max-w-xl">
      <FieldGroup>
        <Field data-invalid={!!error} data-disabled={invite.isPending}>
          <FieldLabel htmlFor="staff-email" required>Email address</FieldLabel>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input id="staff-email" ref={emailInput} name="email" type="email" required maxLength={320} placeholder="name@example.com"
              autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} disabled={invite.isPending}
              aria-invalid={!!error} aria-describedby={error ? 'staff-email-error' : undefined}
              onInvalid={(event) => setError(event.currentTarget.validationMessage)}
              onBlur={({ currentTarget }) => { if (currentTarget.matches(':user-invalid')) setError(currentTarget.validationMessage) }}
              onChange={({ currentTarget }) => setError(currentTarget.matches(':user-invalid') ? currentTarget.validationMessage : '')} />
            <Button type="submit" disabled={invite.isPending}>
              <UserPlusIcon data-icon="inline-start" aria-hidden="true" />
              {invite.isPending && !invite.variables.invitationId ? 'Inviting…' : 'Invite admin'}
            </Button>
          </div>
          {error && <FieldError id="staff-email-error">{error}</FieldError>}
        </Field>
      </FieldGroup>
    </form>

    {!members.length && !invitations.length && <Card><CardContent><Empty className="px-4 py-10 sm:py-14">
      <EmptyHeader>
        <EmptyMedia variant="icon"><UserCogIcon aria-hidden="true" /></EmptyMedia>
        <EmptyTitle><h3>No staff yet</h3></EmptyTitle>
        <EmptyDescription>Enter an email address above to invite your first admin.</EmptyDescription>
      </EmptyHeader>
    </Empty></CardContent></Card>}

    {members.length > 0 && <Card className="gap-0 pb-0">
      <CardHeader className="border-b"><CardTitle><h3>Admins ({members.length})</h3></CardTitle></CardHeader>
      <CardContent className="px-0">
        <ul aria-label="Admins" className="divide-y">
          {members.map((member) => <li key={member.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-6">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar aria-hidden="true"><AvatarFallback><UserCogIcon className="size-4" /></AvatarFallback></Avatar>
              <div className="min-w-0 wrap-anywhere">
                <p className="font-medium">{member.name?.trim() || member.email}</p>
                {member.name?.trim() && <p className="text-xs text-muted-foreground">{member.email}</p>}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">Joined <time dateTime={member.createdAt}>{date.format(new Date(member.createdAt))}</time></p>
            <Button variant="outline" className="self-start sm:self-auto" aria-haspopup="dialog" disabled={invite.isPending} onClick={() => confirmRemoval('member', member)}>
              Remove access<span className="sr-only"> for {member.email}</span>
            </Button>
          </li>)}
        </ul>
      </CardContent>
    </Card>}

    {invitations.length > 0 && <Card className="gap-0 pb-0">
      <CardHeader className="border-b"><CardTitle><h3>Invitations ({invitations.length})</h3></CardTitle></CardHeader>
      <CardContent className="px-0">
        <ul aria-label="Invitations" className="divide-y">
          {invitations.map((item) => <li key={item.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-6">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar aria-hidden="true"><AvatarFallback><MailIcon className="size-4" /></AvatarFallback></Avatar>
              <div className="flex min-w-0 flex-col gap-1">
                <p className="font-medium wrap-anywhere">{item.email}</p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant={item.deliveryStatus === 'failed' ? 'destructive' : 'secondary'}>{deliveryLabel[item.deliveryStatus]}</Badge>
                  <span>{item.status === 'expired' ? 'Expired' : 'Expires'} <time dateTime={item.expiresAt}>{date.format(new Date(item.expiresAt))}</time></span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={invite.isPending} onClick={() => invite.mutate({ invitationId: item.id, email: item.email })}>
                <RotateCwIcon data-icon="inline-start" aria-hidden="true" />
                {invite.isPending && invite.variables.invitationId === item.id ? 'Resending…' : 'Resend'}<span className="sr-only"> invitation to {item.email}</span>
              </Button>
              <Button variant="ghost" aria-haspopup="dialog" disabled={invite.isPending} onClick={() => confirmRemoval('invitation', item)}>
                Revoke<span className="sr-only"> invitation to {item.email}</span>
              </Button>
            </div>
          </li>)}
        </ul>
      </CardContent>
    </Card>}

    <AlertDialog open={confirmOpen} onOpenChange={(open) => { if (!remove.isPending) setConfirmOpen(open) }}
      onOpenChangeComplete={(open) => { if (!open) setRemoving(null) }}>
      {removing && <AlertDialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto wrap-anywhere" finalFocus={remove.isSuccess ? emailInput : undefined}>
        <AlertDialogHeader>
          <AlertDialogTitle>{revoking ? 'Revoke invitation?' : 'Remove admin access?'}</AlertDialogTitle>
          <AlertDialogDescription>{revoking
            ? `The invitation to ${removing.email} will no longer grant access to ${organization.name}.`
            : `${removing.email} will lose admin access to ${organization.name}.`}</AlertDialogDescription>
        </AlertDialogHeader>
        {remove.isError && <p role="alert" className="text-sm text-destructive">{remove.error.message}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate(removing)}>
            {remove.isPending ? 'Removing…' : revoking ? 'Revoke invitation' : 'Remove access'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>}
    </AlertDialog>
  </>
}
