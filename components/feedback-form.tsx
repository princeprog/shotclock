'use client'

import { useId, useRef, type ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CircleAlertIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  feedbackContext, feedbackImpacts, feedbackKinds, isUuid, limits,
  type FeedbackImpact, type FeedbackKind, type FeedbackReceipt,
} from '@/lib/feedback'
import { supportRequest } from '@/lib/support-client'
import { useUserInvalid } from '@/lib/use-user-invalid'

export type FeedbackDraft = { kind: FeedbackKind | ''; impact: FeedbackImpact | ''; summary: string; details: string; diagnostics: boolean }
export const emptyDraft = (kind: FeedbackKind | '' = ''): FeedbackDraft => ({ kind, impact: '', summary: '', details: '', diagnostics: true })

const detailCopy: Record<FeedbackKind, { label: string; hint: string }> = {
  problem: { label: 'What happened?', hint: 'What were you doing, what did you expect and what happened instead?' },
  suggestion: { label: 'What would help?', hint: 'Describe the change and how it would help your league.' },
  question: { label: 'Your question', hint: 'Include the page or workflow you’re asking about.' },
}

const required = <span aria-hidden="true" className="text-destructive">*</span>

function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="field-error hidden items-center gap-1.5 text-sm text-destructive">
      <CircleAlertIcon aria-hidden="true" className="size-4 shrink-0" />
      <span><span className="sr-only">Error: </span>{children}</span>
    </p>
  )
}

const option = 'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors has-checked:border-[#E67145] has-checked:bg-[#E67145]/5 has-focus-visible:ring-3 has-focus-visible:ring-ring/50'
const radio = 'size-4 shrink-0 accent-[#E67145]'

// A controlled form so a dialog can keep the draft when it is dismissed. Native constraints validate the
// fields. Errors show only after interaction (:user-invalid), and the submit button stays enabled.
export function FeedbackForm({ userId, organizationId, page, errorReference, draft, onDraft, onSent }: {
  userId: string
  organizationId?: string
  page: string
  errorReference?: string
  draft: FeedbackDraft
  onDraft: (draft: FeedbackDraft) => void
  onSent: (receipt: FeedbackReceipt) => void
}) {
  const id = useId()
  const client = useQueryClient()
  const form = useRef<HTMLFormElement>(null)
  const announcer = useRef<HTMLParagraphElement>(null)
  useUserInvalid(form, announcer)
  const send = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: () => {
      const context = draft.diagnostics
        ? feedbackContext({
            pathname: page,
            userAgent: navigator.userAgent,
            width: window.innerWidth,
            height: window.innerHeight,
            online: navigator.onLine,
            errorReference,
            release: process.env.NEXT_PUBLIC_SHOTCLOCK_RELEASE,
          })
        : errorReference ? { errorReference } : undefined
      return supportRequest<FeedbackReceipt>(client, 'feedback', userId, {
        kind: draft.kind,
        ...(draft.kind === 'problem' && draft.impact ? { impact: draft.impact } : {}),
        summary: draft.summary.trim(),
        details: draft.details.trim(),
        ...(isUuid(organizationId) ? { organizationId } : {}),
        ...(context ? { context } : {}),
      })
    },
    onSuccess: async (receipt) => {
      onSent(receipt)
      await client.invalidateQueries({ queryKey: ['support', userId, 'feedback'] })
    },
  })
  const update = (change: Partial<FeedbackDraft>) => {
    if (send.isError) send.reset()
    onDraft({ ...draft, ...change })
  }
  const copy = draft.kind ? detailCopy[draft.kind] : { label: 'Details', hint: 'Tell us as much as you can.' }

  return (
    <form
      ref={form}
      className="grid gap-5 text-sm [&_.group:has(:user-invalid)_.field-error]:flex"
      onSubmit={(event) => {
        event.preventDefault()
        if (!send.isPending) send.mutate()
      }}
    >
      <p className="text-muted-foreground">Required fields are marked with {required}<span className="sr-only">an asterisk</span>.</p>
      <fieldset className="group grid gap-2" disabled={send.isPending}>
        <legend className="mb-2 font-medium">What would you like to send? {required}</legend>
        {(Object.keys(feedbackKinds) as FeedbackKind[]).map((kind) => (
          <label key={kind} className={option}>
            <input
              type="radio"
              name="kind"
              value={kind}
              required
              className={radio}
              checked={draft.kind === kind}
              data-error={id + 'kind'}
              onChange={() => update({ kind, impact: kind === 'problem' ? draft.impact : '' })}
            />
            {feedbackKinds[kind].label}
          </label>
        ))}
        <FieldError id={id + 'kind'}>Choose what you’d like to send.</FieldError>
      </fieldset>
      {draft.kind === 'problem' && (
        <fieldset className="group grid gap-2" disabled={send.isPending}>
          <legend className="mb-2 font-medium">How much does it affect you? {required}</legend>
          {(Object.keys(feedbackImpacts) as FeedbackImpact[]).map((impact) => (
            <label key={impact} className={option}>
              <input
                type="radio"
                name="impact"
                value={impact}
                required
                className={radio}
                checked={draft.impact === impact}
                data-error={id + 'impact'}
                onChange={() => update({ impact })}
              />
              {feedbackImpacts[impact]}
            </label>
          ))}
          <FieldError id={id + 'impact'}>Choose how much it affects you.</FieldError>
        </fieldset>
      )}
      <div className="group grid gap-2">
        <label htmlFor={id + 'summary'} className="font-medium">Summary {required}</label>
        <Input
          id={id + 'summary'}
          required
          minLength={limits.summary[0]}
          maxLength={limits.summary[1]}
          autoComplete="off"
          placeholder="For example: The shot clock froze in the second quarter"
          value={draft.summary}
          disabled={send.isPending}
          data-error={id + 'summary-error'}
          className="user-invalid:border-destructive"
          onChange={(event) => update({ summary: event.target.value })}
        />
        <FieldError id={id + 'summary-error'}>Write a summary of at least {limits.summary[0]} characters.</FieldError>
      </div>
      <div className="group grid gap-2">
        <label htmlFor={id + 'details'} className="font-medium">{copy.label} {required}</label>
        <p id={id + 'details-hint'} className="text-muted-foreground">{copy.hint} Leave out passwords and players’ personal details, such as birth dates.</p>
        <Textarea
          id={id + 'details'}
          required
          maxLength={limits.details[1]}
          value={draft.details}
          disabled={send.isPending}
          aria-describedby={id + 'details-hint'}
          data-error={id + 'details-error'}
          className="min-h-28 user-invalid:border-destructive"
          onChange={(event) => update({ details: event.target.value })}
        />
        <FieldError id={id + 'details-error'}>Describe your feedback.</FieldError>
      </div>
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[#E67145]" checked={draft.diagnostics} disabled={send.isPending} onChange={(event) => update({ diagnostics: event.target.checked })} />
        <span>
          Include page and device details
          <span className="block text-muted-foreground">The page, browser, screen size and connection status help us reproduce problems.</span>
        </span>
      </label>
      {errorReference && <p className="text-muted-foreground">Error reference <span className="font-medium text-foreground">{errorReference}</span> is included.</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit">{send.isPending ? 'Sending…' : 'Send feedback'}</Button>
        {send.error && <p role="alert" className="text-destructive">{send.error.message}</p>}
      </div>
      <p ref={announcer} aria-live="polite" className="sr-only" />
    </form>
  )
}

export function FeedbackSent({ receipt, children }: { receipt: FeedbackReceipt; children?: ReactNode }) {
  return (
    <div className="grid gap-4 text-sm">
      <p role="status" className="text-pretty">
        We received your feedback. Your reference is <span className="font-semibold">{receipt.reference}</span>. We’ll reply in <span className="font-medium">Your feedback</span> and by email.
      </p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  )
}
