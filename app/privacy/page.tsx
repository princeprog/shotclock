import { redirect } from 'next/navigation'
import { PrivacyRequests } from '@/components/privacy-requests'
import { RestoreSession, SignOut } from '@/components/session-actions'
import { ShotclockLogo } from '@/components/shotclock-logo'
import { sessionState } from '@/lib/auth-server'

export const metadata = { title: 'Privacy requests · Shotclock' }

export default async function PrivacyPage() {
  const session = await sessionState()
  if (session.state === 'anonymous') redirect('/login')
  if (session.state === 'restore') return <RestoreSession />
  if (session.state === 'unavailable')
    return <main className="p-6">Sign-in is unavailable. Please try again later.</main>
  return (
    <div className="mx-auto max-w-5xl px-5 pb-16 sm:px-8">
      <header className="flex min-h-20 flex-wrap items-center justify-between gap-4 border-b">
        <ShotclockLogo />
        <SignOut />
      </header>
      <PrivacyRequests user={session.user} key={session.user.id} />
    </div>
  )
}
