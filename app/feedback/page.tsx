import { FeedbackCenter } from '@/components/feedback-center'
import { RestoreSession, SignOut } from '@/components/session-actions'
import { ShotclockLogo } from '@/components/shotclock-logo'
import { redirectToLogin } from '@/lib/auth-redirect'
import { sessionState } from '@/lib/auth-server'
import { safePath, safeReference } from '@/lib/feedback'

export const metadata = { title: 'Feedback · Shotclock' }

const first = (value?: string | string[]) => (Array.isArray(value) ? value[0] : value)

// Outside the organizer shell so league officials can use it too. Terms acceptance is not required,
// so people can still report a problem with the terms page itself.
export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ from?: string | string[]; ref?: string | string[] }> }) {
  const session = await sessionState()
  if (session.state === 'anonymous') return redirectToLogin()
  if (session.state === 'restore') return <RestoreSession />
  if (session.state === 'unavailable') return <main className="p-6">Sign-in is unavailable. Please try again later.</main>
  const { from, ref } = await searchParams
  return (
    <div className="mx-auto max-w-6xl px-5 pb-16 sm:px-8">
      <header className="flex min-h-20 flex-wrap items-center justify-between gap-4 border-b">
        <ShotclockLogo />
        <SignOut />
      </header>
      <FeedbackCenter user={session.user} key={session.user.id} from={safePath(first(from))} errorReference={safeReference(first(ref))} />
    </div>
  )
}
