import { isTrustedMutation } from './auth-security.ts'

const fields = {
  acceptance: ['termsVersion', 'noticeVersion', 'acceptTerms', 'acknowledgeNotice'],
  requests: ['kind', 'details', 'organizationId', 'playerId'],
}

async function readBody(request: Request, allowed: string[]) {
  if (!request.body || request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > 16384) {
      await reader.cancel()
      return
    }
    text += decoder.decode(value, { stream: true })
  }
  const json = JSON.parse(text + decoder.decode())
  if (!json || Array.isArray(json) || typeof json !== 'object') return
  if (
    Object.entries(json).some(
      ([key, value]) =>
        !allowed.includes(key) ||
        (key === 'acceptTerms' || key === 'acknowledgeNotice' ? value !== true : typeof value !== 'string'),
    )
  )
    return
  return JSON.stringify(json)
}

function reply(data: unknown, status: number) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

export async function privacyGateway(
  request: Request,
  resource: string,
  access: string | undefined,
  origin: string,
  upstream: (path: string, init: RequestInit) => Promise<Response>,
) {
  const { method, headers } = request
  if ((resource !== 'acceptance' && resource !== 'requests') || !['GET', 'POST'].includes(method))
    return reply({ error: 'Unknown operation.' }, 404)
  const write = method === 'POST'
  if (write && !isTrustedMutation(headers.get('origin'), headers.get('x-requested-with'), origin))
    return reply({ error: 'Use the Shotclock app to submit this form.' }, 403)
  if (!access) return reply({ error: 'Sign in to continue.' }, 401)
  const query = new URL(request.url).searchParams
  const page = query.get('page')
  if (
    query.size &&
    (query.size !== 1 || write || resource !== 'requests' || !page || !/^[1-9]\d{0,5}$/.test(page))
  )
    return reply({ error: 'Invalid request page.' }, 400)
  const body = write ? await readBody(request, fields[resource]).catch(() => undefined) : undefined
  if (write && !body) return reply({ error: 'Check the form fields.' }, 400)
  const auth = { authorization: 'Bearer ' + access }
  try {
    // A session may change in another tab between displaying a form and submitting it.
    if (write) {
      const me = await upstream('/auth/me', { headers: auth, redirect: 'error' })
      if (!me.ok) return reply({ error: 'Check your session.' }, me.status === 401 ? 401 : 503)
      const current = (await me.json()).user?.id
      if (!current || current !== headers.get('x-shotclock-user'))
        return reply({ error: 'Your account changed. Reload before continuing.' }, 409)
    }
    const result = await upstream('/privacy/' + resource + (page ? '?page=' + page : ''), {
      method,
      body,
      redirect: 'error',
      headers: { ...auth, ...(body ? { 'content-type': 'application/json' } : {}) },
    })
    if (!result.ok) {
      const errors: Record<number, string> = {
        400: 'Check each required field.',
        401: 'Sign in to continue.',
        403: 'Access denied.',
        404: 'This player is unavailable. Check the organization and player.',
        409: 'The documents changed. Reload to review them.',
        429: 'Too many requests. Try again later.',
      }
      return reply(
        { error: errors[result.status] ?? 'Privacy service unavailable.' },
        errors[result.status] ? result.status : 503,
      )
    }
    const data = await result.json()
    return reply(
      JSON.parse(
        JSON.stringify(data, (key, value) =>
          /token|cookie|authorization|password|secret/i.test(key) ? undefined : value,
        ),
      ),
      result.status,
    )
  } catch {
    return reply({ error: 'Privacy service unavailable. Try again later.' }, 503)
  }
}
