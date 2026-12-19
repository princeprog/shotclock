import { redirect } from 'next/navigation'
import { PrivacyGate } from '@/components/privacy-gate'
import { RestoreSession } from '@/components/session-actions'
import { sessionState } from '@/lib/auth-server'

export const metadata = { title: 'Terms and privacy notice · Shotclock' }

export default async function TermsPage() {
  const session = await sessionState()
  if (session.state === 'anonymous') redirect('/login')
  if (session.state === 'restore') return <RestoreSession />
  if (session.state === 'unavailable')
    return <main className="p-6">Sign-in is unavailable. Please try again later.</main>
  return <PrivacyGate user={session.user} />
}
