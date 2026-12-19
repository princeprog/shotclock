import { redirect } from 'next/navigation'
import { AuthLayout } from '@/components/auth-layout'
import { LoginForm } from '@/components/login-form'
import { ResumeSession } from '@/components/session-actions'
import { sessionState } from '@/lib/auth-server'
import { signInDestination } from '@/lib/organization-navigation'

// Signed-in users skip the form; an expired session that can be refreshed is restored first.
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ inviteOnly?: string; returnTo?: string | string[] }> }) {
  const session = await sessionState()
  const { inviteOnly, returnTo } = await searchParams
  if (session.state === 'authenticated') redirect(signInDestination(typeof returnTo === 'string' ? returnTo : null))
  const form = <LoginForm inviteOnly={inviteOnly === '1'} />
  return <AuthLayout>{session.state === 'restore' ? <ResumeSession>{form}</ResumeSession> : form}</AuthLayout>
}
