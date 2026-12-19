'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ExternalLink } from 'lucide-react'
import { AuthLayout } from '@/components/auth-layout'
import { SignOut } from '@/components/session-actions'
import { Button } from '@/components/ui/button'
import type { AuthUser } from '@/lib/auth-server'
import { websiteUrl } from '@/lib/league-website'
import { validAcceptance, type Acceptance } from '@/lib/privacy'
import { publishAcceptanceChange } from '@/lib/league-cache'
import { privacyRequest } from '@/lib/privacy-client'

function sameReview(current: Acceptance | null, record: Acceptance | null | undefined) {
  return !!current && !!record && current.userId === record.userId &&
    current.termsVersion === record.termsVersion && current.noticeVersion === record.noticeVersion
}

export function TermsReview({ user, acceptance }: { user: AuthUser; acceptance: Acceptance | null }) {
  const router = useRouter()
  const client = useQueryClient()
  const accepted = !!acceptance?.acceptedAt
  const pendingReview = acceptance?.acceptedAt === null

  // The server already checked on entry. Only a still-open form needs to
  // recheck when the tab resumes or another tab confirms these documents.
  const { data: latest, refetch } = useQuery({
    queryKey: ['privacy', 'acceptance', user.id, acceptance?.termsVersion, acceptance?.noticeVersion],
    enabled: pendingReview,
    initialData: acceptance,
    refetchOnMount: false,
    refetchOnWindowFocus: false, // AppProviders already rechecks active access queries on focus.
    networkMode: 'always',
    staleTime: 0,
    gcTime: 0,
    retry: false,
    queryFn: async () => {
      const record = await privacyRequest<unknown>(client, 'acceptance', user.id)
      return validAcceptance(record, user.id) ? record : null
    },
  })
  const needsRefresh = pendingReview && (!sameReview(acceptance, latest) || !!latest?.acceptedAt)

  useEffect(() => {
    if (needsRefresh) router.refresh()
  }, [needsRefresh, router])

  const submit = useMutation({
    retry: false,
    networkMode: 'always',
    mutationFn: async (form: FormData) => {
      if (!acceptance) throw new Error('Reload to review the current documents.')
      const result = await privacyRequest<unknown>(client, 'acceptance', user.id, {
        termsVersion: acceptance.termsVersion,
        noticeVersion: acceptance.noticeVersion,
        acceptTerms: form.has('terms'),
        acknowledgeNotice: form.has('notice'),
      })
      if (!validAcceptance(result, user.id) || !result.acceptedAt || !sameReview(acceptance, result)) {
        throw new Error('Reload to check your acceptance.')
      }
    },
    // A response can be lost after the database write. Check once, never replay the POST.
    onError: async () => {
      const { data, isSuccess } = await refetch()
      if (isSuccess && data?.acceptedAt && sameReview(acceptance, data)) publishAcceptanceChange()
    },
    onSuccess: () => {
      publishAcceptanceChange()
      router.refresh()
    },
  })
  const checking = submit.isPending || submit.isSuccess || needsRefresh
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
              if (!accepted && !checking) submit.mutate(new FormData(event.currentTarget))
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
                : 'Review both documents once for this account. We’ll only ask again if a version changes.'}{' '}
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
            {submit.error && !checking && (
              <p role="alert" className="text-sm text-destructive">
                {submit.error instanceof TypeError
                  ? 'We couldn’t confirm your choice. Check your connection and try again.'
                  : submit.error.message}
              </p>
            )}
            {accepted ? (
              <Link className="text-sm font-medium underline" href="/organizations">
                Continue to Shotclock
              </Link>
            ) : (
              <Button type="submit" disabled={checking} className="w-full">
                {checking ? 'Checking acceptance…' : 'Confirm and continue'}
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
