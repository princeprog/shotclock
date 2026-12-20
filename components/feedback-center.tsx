'use client'

import { useId, useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FeedbackForm, FeedbackSent, emptyDraft } from '@/components/feedback-form'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { AuthUser } from '@/lib/auth-server'
import {
  feedbackKinds, feedbackStatuses, limits,
  type FeedbackEvent, type FeedbackHistory, type FeedbackItem, type FeedbackReceipt,
} from '@/lib/feedback'
import { supportRequest } from '@/lib/support-client'

const when = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))

function StatusPill({ status }: { status: FeedbackItem['status'] }) {
  const tone = status === 'resolved' ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
    : status === 'planned' ? 'bg-[#E67145]/10 text-[#A64320] dark:text-[#FFAE88]'
    : 'bg-muted text-foreground'
  return <span className={'shrink-0 rounded px-2 py-1 text-xs font-medium ' + tone}>{feedbackStatuses[status]}</span>
}

function Timeline({ events }: { events: FeedbackEvent[] }) {
  if (!events.length) return null
  return (
    <ol className="grid gap-3 border-l-2 pl-4" aria-label="Updates">
      {events.map((event) => (
        <li key={event.id} className="grid gap-1">
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{event.author === 'operator' ? 'Shotclock team' : 'You'}</span> · <time dateTime={event.created_at}>{when(event.created_at)}</time>
          </p>
          {event.kind === 'change' ? (
            <p>Status changed to <span className="font-medium">{event.status ? feedbackStatuses[event.status] : 'updated'}</span>.</p>
          ) : (
            <p className={'whitespace-pre-wrap ' + (event.author === 'operator' ? 'rounded-lg bg-muted/50 p-3' : '')}>{event.body}</p>
          )}
        </li>
      ))}
    </ol>
  )
}

function CommentForm({ item, userId }: { item: FeedbackItem; userId: string }) {
  const id = useId()
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const [body, setBody] = useState('')
  const comment = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: () => supportRequest(client, `feedback/${item.id}/comments`, userId, { body: body.trim() }),
    onSuccess: async () => {
      setBody('')
      setOpen(false)
      await client.invalidateQueries({ queryKey: ['support', userId, 'feedback'] })
    },
  })
  if (!open) return <Button variant="outline" size="sm" className="w-fit" onClick={() => setOpen(true)}>Add details</Button>
  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        if (!comment.isPending) comment.mutate()
      }}
    >
      <label htmlFor={id} className="text-sm font-medium">More details for {item.reference}</label>
      <Textarea id={id} autoFocus required maxLength={limits.comment[1]} value={body} disabled={comment.isPending} className="min-h-20 user-invalid:border-destructive" onChange={(event) => setBody(event.target.value)} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm">{comment.isPending ? 'Sending…' : 'Send'}</Button>
        <Button type="button" size="sm" variant="ghost" disabled={comment.isPending} onClick={() => setOpen(false)}>Cancel</Button>
        {comment.error && <p role="alert" className="text-sm text-destructive">{comment.error.message}</p>}
      </div>
    </form>
  )
}

function Entry({ item, userId }: { item: FeedbackItem; userId: string }) {
  return (
    <li className="grid gap-3 py-5 text-sm wrap-anywhere">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-medium text-pretty">{item.summary}</h3>
        <StatusPill status={item.status} />
      </div>
      <p className="text-xs text-muted-foreground">
        {feedbackKinds[item.kind].short} · {item.reference} · Sent <time dateTime={item.created_at}>{when(item.created_at)}</time>
      </p>
      <details className="group">
        <summary className="w-fit cursor-pointer text-muted-foreground underline-offset-4 hover:underline">Your message</summary>
        <p className="mt-2 whitespace-pre-wrap">{item.details}</p>
      </details>
      <Timeline events={item.events} />
      {item.closed_at ? <p className="text-xs text-muted-foreground">Closed. Send new feedback if you need more help.</p> : <CommentForm item={item} userId={userId} />}
    </li>
  )
}

export function FeedbackCenter({ user, from, errorReference }: { user: AuthUser; from?: string; errorReference?: string }) {
  const client = useQueryClient()
  const [page, setPage] = useState(1)
  const [draft, setDraft] = useState(() => emptyDraft(errorReference ? 'problem' : ''))
  const [receipt, setReceipt] = useState<FeedbackReceipt | null>(null)
  const history = useQuery({
    queryKey: ['support', user.id, 'feedback', page],
    queryFn: () => supportRequest<FeedbackHistory>(client, 'feedback?page=' + page, user.id),
    retry: false,
    gcTime: 0,
    staleTime: 0,
  })
  return (
    <main className="grid gap-8 pt-8 sm:pt-12">
      <div className="grid gap-3">
        <Link href={from ?? '/'} className="w-fit text-sm font-medium underline underline-offset-4">Back to Shotclock</Link>
        <h1 className="text-3xl font-semibold tracking-tight">Feedback</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-pretty text-muted-foreground">
          Report a problem, suggest an improvement or ask a question. We reply here and by email. For a problem that stops a game, also contact support directly from the <Link href="/help" className="underline underline-offset-4">Help Center</Link>.
        </p>
      </div>
      <div className="grid items-start gap-10 md:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <section aria-labelledby="send-heading" className="grid gap-4 rounded-xl border bg-card p-5 sm:p-6">
          <div>
            <h2 id="send-heading" className="text-lg font-semibold">Send feedback</h2>
            <p className="mt-1 text-sm text-muted-foreground wrap-anywhere">From {user.email}</p>
          </div>
          {receipt ? (
            <FeedbackSent receipt={receipt}>
              <Button variant="outline" onClick={() => { setReceipt(null); setDraft(emptyDraft()) }}>Send more feedback</Button>
            </FeedbackSent>
          ) : (
            <FeedbackForm
              userId={user.id}
              page={from ?? '/feedback'}
              errorReference={errorReference}
              draft={draft}
              onDraft={setDraft}
              onSent={(sent) => { setReceipt(sent); setPage(1) }}
            />
          )}
        </section>
        {/* Reply emails link to this section, so phones open on the conversation rather than the form. */}
        <section id="your-feedback" aria-labelledby="history-heading" className="grid min-w-0 scroll-mt-6 gap-2">
          <h2 id="history-heading" className="text-lg font-semibold">Your feedback</h2>
          {history.isPending ? (
            <p role="status" className="text-sm text-muted-foreground">Loading your feedback…</p>
          ) : history.isError ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
              {history.error.message}
              <Button variant="outline" size="sm" onClick={() => void history.refetch()}>Try again</Button>
            </div>
          ) : !history.data.items.length ? (
            <p className="text-sm text-muted-foreground">You haven’t sent any feedback yet.</p>
          ) : (
            <>
              <ol className="divide-y border-y">
                {history.data.items.map((item) => <Entry key={item.id} item={item} userId={user.id} />)}
              </ol>
              {(page > 1 || history.data.hasMore) && (
                <div className="flex items-center gap-2 pt-2">
                  <p className="mr-auto text-sm text-muted-foreground">Page {page}</p>
                  <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
                  <Button variant="outline" size="sm" disabled={!history.data.hasMore} onClick={() => setPage(page + 1)}>Next</Button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  )
}
