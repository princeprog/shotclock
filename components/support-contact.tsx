'use client'

import { MailIcon, PhoneIcon } from 'lucide-react'
import { useSupportContact } from '@/components/app-providers'
import { mailHref, phoneHref } from '@/lib/support-contact'

// The operator's support details from the organizer's server settings, with a fallback when none are set.
export function SupportDetails({ subject = 'Shotclock support', urgent = false }: { subject?: string; urgent?: boolean }) {
  const { email, phone, hours } = useSupportContact()
  if (!email && !phone) return <p className="text-sm text-muted-foreground">Ask the person who invited you to Shotclock for help.</p>
  return (
    <div className="grid gap-2 text-sm">
      {urgent && phone && <p className="text-muted-foreground">For a problem that stops a game, call or message:</p>}
      {phone && (
        <a className="inline-flex w-fit items-center gap-2 font-medium underline-offset-4 hover:underline" href={phoneHref(phone)}>
          <PhoneIcon aria-hidden="true" className="size-4 text-muted-foreground" />
          {phone}
        </a>
      )}
      {email && (
        <a className="inline-flex w-fit items-center gap-2 font-medium wrap-anywhere underline-offset-4 hover:underline" href={mailHref(email, subject)}>
          <MailIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          {email}
        </a>
      )}
      {hours && <p className="text-muted-foreground">{hours}</p>}
    </div>
  )
}
