import { isTrustedMutation } from './auth-security.ts'
import { isUuid, validComment, validFeedback } from './feedback.ts'
import { validPageError } from './page-error.ts'

type Route = { path: string; write: boolean; checkUser: boolean; valid?: (body: unknown) => boolean }

// Only these support operations reach the API. Anything else is refused before credentials are attached.
// An error report needs no account check: it carries no identity and is grouped by the API.
function route(method: string, segments: string[]): Route | undefined {
  const [first, id, action, ...rest] = segments
  if (first === 'errors' && !id && method === 'POST') return { path: '/support/errors', write: true, checkUser: false, valid: validPageError }
  if (rest.length || first !== 'feedback') return
  if (method === 'GET' && !id) return { path: '/support/feedback', write: false, checkUser: false }
  if (method === 'POST' && !id) return { path: '/support/feedback', write: true, checkUser: true, valid: validFeedback }
  if (method === 'POST' && isUuid(id) && action === 'comments') return { path: `/support/feedback/${id}/comments`, write: true, checkUser: true, valid: validComment }
}

async function readBody(request: Request, limit: number) {
  if (!request.body || request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      return
    }
    text += decoder.decode(value, { stream: true })
  }
  return JSON.parse(text + decoder.decode()) as unknown
}

function reply(data: unknown, status: number, headers: Record<string, string> = {}) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store', ...headers } })
}

const errors: Record<number, string> = {
  400: 'Check the form fields and try again.',
  401: 'Sign in to continue.',
  403: 'Access denied.',
  404: 'This feedback is unavailable.',
  409: 'This feedback is closed. Send new feedback instead.',
  429: 'You’ve sent a lot of feedback recently. Try again later.',
}

export async function supportGateway(
  request: Request,
  segments: string[],
  access: string | undefined,
  origin: string,
  upstream: (path: string, init: RequestInit) => Promise<Response>,
) {
  const { method, headers } = request
  const target = route(method, segments)
  if (!target) return reply({ error: 'Unknown operation.' }, 404)
  if (target.write && !isTrustedMutation(headers.get('origin'), headers.get('x-requested-with'), origin))
    return reply({ error: 'Use the Shotclock app to send this form.' }, 403)
  if (!access) return reply({ error: 'Sign in to continue.' }, 401)
  const query = new URL(request.url).searchParams
  const page = query.get('page')
  if (query.size && (target.write || query.size !== 1 || !page || !/^[1-9]\d{0,4}$/.test(page)))
    return reply({ error: 'Invalid request page.' }, 400)
  let body: string | undefined
  if (target.write) {
    const data = await readBody(request, 24576).catch(() => undefined)
    if (!target.valid?.(data)) return reply({ error: 'Check the form fields and try again.' }, 400)
    body = JSON.stringify(data)
  }
  const auth = { authorization: 'Bearer ' + access }
  try {
    // The account can change in another tab between opening a form and sending it.
    if (target.checkUser) {
      const me = await upstream('/auth/me', { headers: auth, redirect: 'error' })
      if (!me.ok) return reply({ error: 'Check your session.' }, me.status === 401 ? 401 : 503)
      const current = (await me.json()).user?.id
      if (!current || current !== headers.get('x-shotclock-user'))
        return reply({ error: 'Your account changed. Reload before continuing.' }, 409)
    }
    const result = await upstream(target.path + (page ? '?page=' + page : ''), {
      method,
      body,
      redirect: 'error',
      headers: { ...auth, ...(body ? { 'content-type': 'application/json' } : {}) },
    })
    if (!result.ok) {
      const retry = result.status === 429 ? result.headers.get('retry-after') : null
      return reply(
        { error: errors[result.status] ?? 'Support is unavailable. Try again later.' },
        errors[result.status] ? result.status : 503,
        retry && /^\d{1,6}$/.test(retry) ? { 'Retry-After': retry } : {},
      )
    }
    const data = await result.json()
    return reply(
      JSON.parse(JSON.stringify(data, (key, value) => (/token|cookie|authorization|password|secret/i.test(key) ? undefined : value))),
      result.status,
    )
  } catch {
    return reply({ error: 'Support is unavailable. Try again later.' }, 503)
  }
}
