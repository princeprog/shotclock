import { rateLimitResponse } from '@/lib/rate-limit'
import { officialRoles } from '@/lib/official-roles'
import { NextRequest, NextResponse } from 'next/server'
import { ACCESS_COOKIE, apiFetch, appOrigin } from '@/lib/auth-server'
import { isTrustedMutation, trustedClientHeaders } from '@/lib/auth-security'

function json(data: object, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params
  if (!['lookup', 'register', 'accept'].includes(action)) return json({ error: 'Not found' }, 404)
  if (!isTrustedMutation(request.headers.get('origin'), request.headers.get('x-requested-with'), appOrigin())) return json({ error: 'Forbidden' }, 403)
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return json({ error: 'Invalid request' }, 415)
  const access = action === 'accept' ? request.cookies.get(ACCESS_COOKIE)?.value : undefined
  if (action === 'accept' && !access) return json({ error: 'Not authenticated' }, 401)

  let body: string
  try {
    const text = await request.text()
    if (Buffer.byteLength(text) > (action === 'register' ? 8192 : 1024)) return json({ error: 'Request too large' }, 413)
    const { token, name, password } = JSON.parse(text) as Record<string, unknown>
    if (typeof token !== 'string' || !token.trim() || token.length > 1024) throw new Error()
    if (action === 'register') {
      if (typeof name !== 'string' || !name.trim() || typeof password !== 'string') throw new Error()
      // The invitation alone identifies the address being verified.
      body = JSON.stringify({ token, name: name.trim(), password })
    } else body = JSON.stringify({ token })
  } catch { return json({ error: 'Invalid request' }, 400) }

  try {
    const upstream = await apiFetch(`/invitations/${action}`, {
      method: 'POST', body,
      headers: {
        'content-type': 'application/json',
        ...trustedClientHeaders(request.headers, process.env.AUTH_GATEWAY_SECRET, process.env.AUTH_TRUSTED_CLIENT_IP_HEADER),
        ...(access ? { authorization: `Bearer ${access}` } : {}),
      },
    })
    const data = await upstream.json().catch(() => ({}))
    if (!upstream.ok) {
      if (upstream.status === 403 && data.code === 'ORGANIZATION_SUSPENDED') return json({ error: 'Organization access is suspended.', code: data.code }, 403)
      if (upstream.status === 403) return json({ error: 'Sign in with the verified email on this invitation.' }, 403)
      if (upstream.status === 401) return json({ error: 'Please sign in again.' }, 401)
      if (upstream.status === 429) return rateLimitResponse(upstream)
      if (upstream.status === 404 || (upstream.status === 400 && action === 'lookup')) return json({ error: 'This invitation link isn’t valid.' }, 404)
      if ([400, 409, 410].includes(upstream.status)) return json({ error: 'Couldn’t accept this invitation. Check your details and reopen the link.' }, upstream.status)
      return json({ error: 'Service unavailable' }, 503)
    }
    const { type, organizationName, leagueName, email, status, accountExists, organizationId, leagueId } = data
    if (!['onboarding', 'transfer', 'staff', 'scorekeeper'].includes(type)) return json({ error: 'Invalid invitation response' }, 503)
    const role = type === 'scorekeeper' || type === 'staff' ? data.role : undefined
    if (type === 'staff' ? role !== 'admin' : role !== undefined && !officialRoles.includes(role)) return json({ error: 'Invalid invitation role' }, 503)
    if (action !== 'lookup') return json({ type, role, organizationId, leagueId, leagueName })
    if (typeof email !== 'string' || typeof organizationName !== 'string' || typeof accountExists !== 'boolean' ||
        !['pending', 'accepted', 'expired', 'revoked', 'suspended'].includes(status)) return json({ error: 'Invalid invitation response' }, 503)
    return json({ type, role, organizationName, leagueName, email, status, accountExists })
  } catch { return json({ error: 'Service unavailable' }, 503) }
}
