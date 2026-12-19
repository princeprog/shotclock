import type { ReactNode } from 'react'
import { cookies } from 'next/headers'
import { ACCESS_COOKIE, apiFetch, type AuthUser } from '@/lib/auth-server'
import { validAcceptance } from '@/lib/privacy'
import { RestoreSession } from '@/components/session-actions'
import { TermsReview } from '@/components/terms-review'

// Mount inside the authenticated server boundary, before rendering workspace or game controls.
export async function PrivacyGate({ user, children }: { user: AuthUser; children?: ReactNode }) {
  const access = (await cookies()).get(ACCESS_COOKIE)?.value
  if (!access) return <RestoreSession />
  const response = await apiFetch('/privacy/acceptance', {
    headers: { authorization: 'Bearer ' + access },
    redirect: 'error',
  }).catch(() => null)
  if (response?.status === 401) return <RestoreSession />
  const data: unknown = response?.ok ? await response.json().catch(() => null) : null
  if (!validAcceptance(data, user.id)) return <TermsReview user={user} acceptance={null} />
  if (data.acceptedAt && children !== undefined) return <>{children}</>
  // A different account or document pair needs a fresh, unchecked form.
  return <TermsReview key={JSON.stringify([user.id, data.termsVersion, data.noticeVersion])} user={user} acceptance={data} />
}
