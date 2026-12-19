'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ExternalLink } from 'lucide-react'
import { AuthLayout } from '@/components/auth-layout'
import { SignOut } from '@/components/session-actions'
import { Button } from '@/components/ui/button'
import type { AuthUser } from '@/lib/auth-server'
import { websiteUrl } from '@/lib/league-website'
import { validAcceptance, type Acceptance } from '@/lib/privacy'
import { privacyRequest } from '@/lib/privacy-client'

export function TermsReview({ user, acceptance }: { user: AuthUser; acceptance: Acceptance | null }) {
  const router = useRouter()
  const client = useQueryClient()
  const submit = useMutation({
    retry: false,
    mutationFn: async (form: FormData) => {
      if (!acceptance) throw new Error('Reload to review the current documents.')
      const result = await privacyRequest<Acceptance>(client, 'acceptance', user.id, {
        termsVersion: acceptance.termsVersion,
        noticeVersion: acceptance.noticeVersion,
        acceptTerms: form.has('terms'),
        acknowledgeNotice: form.has('notice'),
      })
      if (!validAcceptance(result, user.id) || !result.acceptedAt)
        throw new Error('Reload to check your acceptance.')
    },
    onSuccess: () => router.refresh(),
  })
  const accepted = !!acceptance?.acceptedAt
  return (
    <AuthLayout>
      <div className="space-y-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight text-balance">
            {accepted ? 'Your terms and privacy notice' : 'Before you continue'}
          </h1>
          <p className="text-sm text-muted-foreground wrap-anywhere">Signed in as {user.email}</p>
        </div>
        {!acceptance ? (
          <div className="space-y-4">
            <p role="alert">
              We couldn’t check the current documents. Your workspace will stay closed until we can verify your
              acceptance.
            </p>
            <Button onClick={() => router.refresh()}>Try again</Button>
          </div>
        ) : (
          <form
            method="post"
            className="space-y-5"
            onSubmit={(event) => {
              event.preventDefault()
              if (!accepted && !submit.isPending) submit.mutate(new FormData(event.currentTarget))
            }}
          >
            <p className="text-sm leading-relaxed">
              {accepted
                ? 'You reviewed these versions on ' +
                  new Date(acceptance.acceptedAt!).toLocaleDateString('en-PH', {
                    timeZone: 'Asia/Manila',
                    dateStyle: 'long',
                  }) +
                  '.'
                : 'Read both documents to use the workspace or score games.'}{' '}
              Player publication needs a separate decision.
            </p>
            {(
              [
                ['terms', 'Terms of use', acceptance.termsVersion, 'I agree to the terms of use.'],
                ['notice', 'Privacy notice', acceptance.noticeVersion, 'I acknowledge the privacy notice.'],
              ] as const
            ).map(([id, title, version, label]) => (
              <div key={id} className="space-y-3 rounded-xl border p-4">
                <a
                  href={websiteUrl() + '/legal/' + (id === 'terms' ? 'terms' : 'privacy')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-3 font-medium underline-offset-4 hover:underline"
                >
                  {title}
                  <span className="sr-only"> (opens in a new tab)</span>
                  <ExternalLink aria-hidden size={16} />
                </a>
                <p className="text-xs text-muted-foreground">Version {version}</p>
                {!accepted && (
                  <div className="flex items-start gap-2">
                    <input
                      className="mt-0.5 size-4 shrink-0 accent-primary"
                      type="checkbox"
                      name={id}
                      id={id}
                      required
                    />
                    <label htmlFor={id} className="text-sm">
                      {label}{' '}
                      <span aria-hidden className="text-destructive">
                        *
                      </span>
                    </label>
                  </div>
                )}
              </div>
            ))}
            {submit.error && (
              <p role="alert" className="text-sm text-destructive">
                {submit.error.message}
              </p>
            )}
            {accepted ? (
              <Link className="text-sm font-medium underline" href="/organizations">
                Continue to Shotclock
              </Link>
            ) : (
              <Button type="submit" disabled={submit.isPending || submit.isSuccess} className="w-full">
                {submit.isPending || submit.isSuccess ? 'Checking acceptance…' : 'Confirm and continue'}
              </Button>
            )}
          </form>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/privacy" className="text-sm underline underline-offset-4">
            Privacy requests
          </Link>
          <SignOut />
        </div>
      </div>
    </AuthLayout>
  )
}
