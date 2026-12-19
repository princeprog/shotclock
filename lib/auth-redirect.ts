import 'server-only'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { loginUrl } from '@/lib/organization-navigation'

export async function redirectToLogin(): Promise<never> {
  const request = await headers()
  return redirect(loginUrl(request.get('x-shotclock-path')))
}
