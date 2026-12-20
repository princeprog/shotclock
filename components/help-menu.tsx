'use client'

import { useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { BookOpenIcon, CircleHelpIcon, InboxIcon, LifeBuoyIcon, MailIcon, MessageSquarePlusIcon, PhoneIcon } from 'lucide-react'
import { useSupportContact } from '@/components/app-providers'
import { FeedbackDialog } from '@/components/feedback-dialog'
import { useWorkspace } from '@/components/workspace-context'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { helpForPath, helpHref } from '@/lib/help'
import { mailHref, phoneHref } from '@/lib/support-contact'

const newTab = <span className="sr-only"> (opens in a new tab)</span>

// Help and feedback pages open in a new tab so unsaved forms and schedule drafts stay where they are.
// Feedback can also be sent in place from a dialog that keeps its draft when dismissed.
export function HelpMenu({ userId }: { userId: string }) {
  const help = helpForPath(usePathname())
  const { organization } = useWorkspace()
  const { email, phone } = useSupportContact()
  const [feedback, setFeedback] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button ref={trigger} variant="ghost" size="sm" className="gap-1.5 text-muted-foreground hover:text-foreground" />}>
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
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => setFeedback(true)}><MessageSquarePlusIcon />Send feedback</DropdownMenuItem>
            <DropdownMenuItem render={<a href="/feedback" target="_blank" rel="noopener" />}>
              <InboxIcon />Your feedback{newTab}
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
      <FeedbackDialog userId={userId} organizationId={organization?.id} open={feedback} onOpenChange={setFeedback} finalFocus={trigger} />
    </>
  )
}
