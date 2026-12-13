import { redirect } from 'next/navigation'
import { AuthLayout } from '@/components/auth-layout'
import { LoginForm } from '@/components/login-form'
import { ResumeSession } from '@/components/session-actions'
import { sessionState } from '@/lib/auth-server'

// Signed-in users skip the form; an expired session that can be refreshed is restored first.
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ inviteOnly?: string }> }) {
  const session = await sessionState()
  if (session.state === 'authenticated') redirect('/organizations')
  const form = <LoginForm inviteOnly={(await searchParams).inviteOnly === '1'} />
  return <AuthLayout>{session.state === 'restore' ? <ResumeSession>{form}</ResumeSession> : form}</AuthLayout>
}
