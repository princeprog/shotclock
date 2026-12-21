'use client'

import { useState, type ReactElement, type ReactNode, type RefObject } from 'react'
import { usePathname } from 'next/navigation'
import { FeedbackForm, FeedbackSent, emptyDraft } from '@/components/feedback-form'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import type { FeedbackKind, FeedbackReceipt } from '@/lib/feedback'

// Feedback without leaving the page. Dismissing keeps the draft until it is sent.
export function FeedbackDialog({ userId, organizationId, kind = '', trigger, open, onOpenChange, finalFocus }: {
  userId: string
  organizationId?: string
  kind?: FeedbackKind | ''
  trigger?: { render: ReactElement; label: ReactNode }
  open?: boolean
  onOpenChange?: (open: boolean) => void
  finalFocus?: RefObject<HTMLElement | null>
}) {
  const pathname = usePathname()
  const [draft, setDraft] = useState(() => emptyDraft(kind))
  const [receipt, setReceipt] = useState<FeedbackReceipt | null>(null)
  const reset = () => {
    setReceipt(null)
    setDraft(emptyDraft(kind))
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange?.(next)
        if (!next && receipt) reset()
      }}
    >
      {trigger && <DialogTrigger render={trigger.render}>{trigger.label}</DialogTrigger>}
      <DialogContent finalFocus={finalFocus} className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{receipt ? 'Thanks for your feedback' : 'Send feedback'}</DialogTitle>
          <DialogDescription>{receipt ? 'We’ll look at it soon.' : 'Report a problem, suggest an improvement or ask a question.'}</DialogDescription>
        </DialogHeader>
        {receipt ? (
          <FeedbackSent receipt={receipt}>
            <Button nativeButton={false} render={<a href="/feedback" target="_blank" rel="noopener" />}>
              View your feedback<span className="sr-only"> (opens in a new tab)</span>
            </Button>
            <Button variant="outline" onClick={reset}>Send more feedback</Button>
            <DialogClose render={<Button variant="ghost" />}>Done</DialogClose>
          </FeedbackSent>
        ) : (
          <FeedbackForm userId={userId} organizationId={organizationId} page={pathname} draft={draft} onDraft={setDraft} onSent={setReceipt} />
        )}
      </DialogContent>
    </Dialog>
  )
}

export function ReportProblem({ userId }: { userId: string }) {
  return <FeedbackDialog userId={userId} kind="problem" trigger={{ render: <Button variant="outline" className="w-fit" />, label: 'Report a problem' }} />
}
