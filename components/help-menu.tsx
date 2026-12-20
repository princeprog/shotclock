'use client'

import { usePathname } from 'next/navigation'
import { BookOpenIcon, CircleHelpIcon, LifeBuoyIcon, MailIcon, PhoneIcon } from 'lucide-react'
import { useSupportContact } from '@/components/app-providers'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { helpForPath, helpHref } from '@/lib/help'
import { mailHref, phoneHref } from '@/lib/support-contact'

const newTab = <span className="sr-only"> (opens in a new tab)</span>

// Help opens in a new tab so unsaved forms and schedule drafts stay where they are.
export function HelpMenu() {
  const help = helpForPath(usePathname())
  const { email, phone } = useSupportContact()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground hover:text-foreground" />}>
        <CircleHelpIcon aria-hidden="true" />
        Help
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          {help && (
            <DropdownMenuItem render={<a href={helpHref(help)} target="_blank" rel="noopener" />}>
              <BookOpenIcon />Help for this page{newTab}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem render={<a href="/help" target="_blank" rel="noopener" />}>
            <LifeBuoyIcon />Help Center{newTab}
          </DropdownMenuItem>
        </DropdownMenuGroup>
        {(email || phone) && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Contact support</DropdownMenuLabel>
              {phone && <DropdownMenuItem render={<a href={phoneHref(phone)} />}><PhoneIcon />Call {phone}</DropdownMenuItem>}
              {email && <DropdownMenuItem render={<a href={mailHref(email, 'Shotclock support')} />}><MailIcon />Email support</DropdownMenuItem>}
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
