'use client'

import { useRef, type ReactNode } from 'react'
import { CircleHelpIcon, ExternalLinkIcon, XIcon } from 'lucide-react'
import { HelpSections } from '@/components/help-content'
import { SupportDetails } from '@/components/support-contact'
import { Button } from '@/components/ui/button'
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { consoleHelpSections, type ConsoleGuide } from '@/lib/help'
import { helpArticles } from '@/lib/help-articles'

// A side sheet keeps the game on screen. Clock shortcuts pause while it is open. Focus starts on the close
// button at the top, so the sheet opens at its first section rather than scrolled to the first link.
export function ConsoleHelp({ guide, size = 'default', footer }: { guide: ConsoleGuide; size?: 'default' | 'sm'; footer?: ReactNode }) {
  const close = useRef<HTMLButtonElement>(null)
  return (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" size={size} className={size === 'default' ? 'min-h-11 px-3' : undefined} />}>
        <CircleHelpIcon aria-hidden="true" data-icon="inline-start" />
        Help
      </SheetTrigger>
      <SheetContent side="right" showCloseButton={false} initialFocus={close} className="gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="relative border-b pr-14">
          <SheetTitle>{guide === 'scorekeeping' ? 'Scoring help' : 'Clock help'}</SheetTitle>
          <SheetDescription>Quick answers without leaving the game.</SheetDescription>
          <SheetClose render={<Button ref={close} variant="ghost" size="icon-sm" className="absolute top-3 right-3" />}>
            <XIcon aria-hidden="true" />
            <span className="sr-only">Close help</span>
          </SheetClose>
        </SheetHeader>
        <div className="grid gap-7 p-4">
          <HelpSections sections={consoleHelpSections(helpArticles, guide)} level={3} />
          <section aria-labelledby="console-support" className="grid gap-3 rounded-lg border bg-muted/30 p-4">
            <h3 id="console-support" className="font-semibold">Need help now?</h3>
            <SupportDetails urgent subject="Shotclock game-day support" />
            {footer}
          </section>
          <a href={'/help/' + guide} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 text-sm font-medium underline-offset-4 hover:underline">
            Open the full guide<ExternalLinkIcon aria-hidden="true" className="size-3.5" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      </SheetContent>
    </Sheet>
  )
}
