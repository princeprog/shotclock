'use client'

import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { PlusIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { leagueRequest } from '@/lib/league-client'
import { browserTimeZone } from '@/lib/league-time'
import { TimeZonePicker } from '@/components/time-zone-picker'

type CreatedLeague = { id: string; name: string }

// League name, location and time zone. The time zone starts as the browser's own.
export function LeagueForm({ organizationId, onCreated, onCancel, onPendingChange }: { organizationId: string; onCreated?: (league: CreatedLeague) => void; onCancel?: () => void; onPendingChange?: (pending: boolean) => void }) {
  const client = useQueryClient()
  const [name, setName] = useState('')
  const [location, setLocation] = useState('')
  const [timeZone, setTimeZone] = useState(browserTimeZone)
  const [nameError, setNameError] = useState('')
  const createLeague = useMutation({
    mutationFn: (body: { name: string; location: string | null; timeZone: string | null }) => leagueRequest<CreatedLeague>(`organizations/${organizationId}/leagues`, client, 'POST', body),
    onSuccess: (league) => { toast.success('League created.'); onCreated?.(league) },
    onSettled: () => onPendingChange?.(false),
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName) { setNameError('Enter a league name.'); return }
    setNameError('')
    onPendingChange?.(true)
    createLeague.mutate({ name: trimmedName, location: location.trim() || null, timeZone: timeZone || null })
  }

  return <form onSubmit={submit} className="flex flex-col gap-6">
    <FieldGroup className="gap-4">
      <Field data-invalid={!!nameError}><FieldLabel htmlFor="create-league-name" required>League name</FieldLabel><Input id="create-league-name" value={name} onChange={(event) => { setName(event.target.value); setNameError('') }} maxLength={120} required disabled={createLeague.isPending} aria-invalid={!!nameError} />{nameError && <FieldError>{nameError}</FieldError>}</Field>
      <Field><FieldLabel htmlFor="create-league-location">Location (optional)</FieldLabel><Input id="create-league-location" value={location} onChange={(event) => setLocation(event.target.value)} maxLength={160} disabled={createLeague.isPending} /></Field>
      <Field><FieldLabel htmlFor="create-league-time-zone">Time zone</FieldLabel><TimeZonePicker id="create-league-time-zone" value={timeZone} onChange={setTimeZone} disabled={createLeague.isPending} /></Field>
    </FieldGroup>
    {createLeague.isError && <FieldError>{createLeague.error.message}</FieldError>}
    <DialogFooter>{onCancel && <Button type="button" variant="outline" disabled={createLeague.isPending} onClick={onCancel}>Cancel</Button>}<Button type="submit" disabled={createLeague.isPending}>{createLeague.isPending ? 'Creating…' : 'Create league'}</Button></DialogFooter>
  </form>
}

export function CreateLeagueDialog({ organizationId, first = false }: { organizationId: string; first?: boolean }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  // A new form each time the dialog opens clears earlier input and picks up the current time zone.
  const [formKey, setFormKey] = useState(0)

  function changeOpen(nextOpen: boolean) {
    if (pending) return
    if (nextOpen) setFormKey((key) => key + 1)
    setOpen(nextOpen)
  }

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger render={<Button />}><PlusIcon data-icon="inline-start" />{first ? 'Create your first league' : 'Create league'}</DialogTrigger>
    <DialogContent showCloseButton={!pending}>
      <DialogHeader><DialogTitle>{first ? 'Create your first league' : 'Create a league'}</DialogTitle><DialogDescription>Enter a name, location and time zone. You can change these later.</DialogDescription></DialogHeader>
      <LeagueForm key={formKey} organizationId={organizationId} onCreated={() => setOpen(false)} onCancel={() => changeOpen(false)} onPendingChange={setPending} />
    </DialogContent>
  </Dialog>
}
