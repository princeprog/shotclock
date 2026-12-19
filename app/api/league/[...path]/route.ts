import { NextRequest, NextResponse } from 'next/server'
import { ACCESS_COOKIE, apiFetch, appOrigin } from '@/lib/auth-server'
import { isTrustedMutation } from '@/lib/auth-security'
import { rateLimitResponse } from '@/lib/rate-limit'

const uuid = '[0-9a-fA-F-]{36}'
const routes: Record<string, RegExp[]> = {
  GET: [new RegExp(`^(seasons/${uuid}/reports/(schedule|standings|player-stats)|games/${uuid}/reports/scoresheet)$`), new RegExp(`^(organizations|organizations/${uuid}|organizations/${uuid}/(leagues|seasons|teams|team-seasons|venues|players|setup|staff|activity)|leagues/${uuid}|leagues/${uuid}/(seasons|teams|venues)|seasons/${uuid}|seasons/${uuid}/(teams|games|standings|dashboard|divisions|consents|schedule/status)|teams/${uuid}|season-teams/${uuid}(/roster)?|games/${uuid}/schedule-history|divisions/${uuid}/schedule/status|leagues/${uuid}/scorekeepers|scorekeeping/games|games/${uuid}/live(/(events|displays|stream))?)$`)],
  POST: [new RegExp(`^seasons/${uuid}/roster-imports(/preview)?$`), new RegExp(`^(organizations/${uuid}/(leagues|players|players/${uuid}/fork|staff/invitations(/${uuid}/resend)?)|(leagues|seasons)/${uuid}/(archive|restore)|leagues/${uuid}/(seasons|teams|venues)|seasons/${uuid}/(status|teams|games|divisions|consents)|season-teams/${uuid}/roster|games/${uuid}/(score|forfeit)|divisions/${uuid}/(schedule|playoffs)(/preview)?|seasons/${uuid}/schedule(/preview)?|seasons/${uuid}/schedule/(estimate|validate|suggest)|seasons/${uuid}/schedule/calendar|leagues/${uuid}/invitations|games/${uuid}/live/(start|claim|cancel|events|participation|period|finish|reopen|displays|clock/(commands|claim|release|heartbeat))|games/${uuid}/live/events/${uuid}/(void|correct))$`)],
  PATCH: [new RegExp(`^((organizations|leagues|seasons|teams|season-teams|rosters|games|venues|divisions|players|league-members)/${uuid}|leagues/${uuid}/publication|organizations/${uuid}/setup)$`)],
  DELETE: [new RegExp(`^(games/${uuid}/live/displays/${uuid}|(divisions|season-teams|rosters|games|teams|venues|leagues|seasons|invitations|league-members)/${uuid}|organizations/${uuid}/players/${uuid}|organizations/${uuid}/staff/(invitations/)?${uuid}|consents/${uuid})$`)],
}

async function readBoundedBody(request: NextRequest, limit: number): Promise<string | null> {
  if (!request.body) return ''
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let bytes = 0
  let body = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) return body + decoder.decode()
    bytes += value.byteLength
    if (bytes > limit) { await reader.cancel().catch(() => {}); return null }
    body += decoder.decode(value, { stream: true })
  }
}

async function forward(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
  const route = path.join('/')
  if (!routes[request.method]?.some((pattern) => pattern.test(route))) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (request.method !== 'GET' && !isTrustedMutation(request.headers.get('origin'), request.headers.get('x-requested-with'), appOrigin())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const access = request.cookies.get(ACCESS_COOKIE)?.value
  if (!access) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  let body: string | undefined
  if (request.method !== 'GET') {
    // Deletes normally have no body; the typed-name confirmation for leagues and seasons is sent as JSON.
    if (request.method !== 'DELETE' || request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
      if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return NextResponse.json({ error: 'Invalid request' }, { status: 415 })
      const saveSchedule = request.method === 'POST' && new RegExp(`^(divisions|seasons)/${uuid}/(schedule|playoffs)(?:/validate)?$`).exec(route)
      // Season previews, estimates and suggestions can carry team availability and the whole draft, so they share the season save limit.
      const seasonPlanning = request.method === 'POST' && new RegExp(`^seasons/${uuid}/(schedule|playoffs)/(preview|estimate|suggest)$`).test(route)
      // A batch of up to 100 live plays queued while offline.
      const livePlays = request.method === 'POST' && new RegExp(`^games/${uuid}/live/events$`).test(route)
      const rosterImport = request.method === 'POST' && route.includes('/roster-imports')
      const limit = saveSchedule ? (saveSchedule[1] === 'seasons' ? 2 * 1024 * 1024 : 256 * 1024) : seasonPlanning || rosterImport ? 2 * 1024 * 1024 : livePlays ? 64 * 1024 : 8192
      const boundedBody = await readBoundedBody(request, limit)
      if (boundedBody === null) return NextResponse.json({ error: 'Request too large' }, { status: 413 })
      body = request.method === 'DELETE' && !boundedBody ? undefined : boundedBody
      if (body !== undefined) {
        try {
          const parsed: unknown = JSON.parse(body)
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error()
          // Organization edits carry only a name; setup changes carry only a known action.
          const setup = new RegExp(`^organizations/${uuid}/setup$`).test(route)
          if (request.method === 'PATCH' && setup &&
            (Object.keys(parsed).length !== 1 || !('action' in parsed) || !['start', 'dismiss', 'resume', 'complete'].includes(String(parsed.action)))) throw new Error()
          if (request.method === 'PATCH' && route.startsWith('organizations/') && !setup &&
            (Object.keys(parsed).length !== 1 || !('name' in parsed) || typeof parsed.name !== 'string')) throw new Error()
        }
        catch { return NextResponse.json({ error: 'Invalid request' }, { status: 400 }) }
      }
    }
  }
  try {
    if (route.endsWith('/live/stream')) {
      const { apiUrl } = await import('@/lib/auth-server')
      const response = await fetch(apiUrl() + '/league/' + route, {
        signal: request.signal, cache:'no-store', headers:{ authorization:'Bearer ' + access, accept:'text/event-stream' },
      })
      if (response.status === 429) return rateLimitResponse(response)
      if (!response.ok) return new NextResponse(null,{ status:response.status })
      return new NextResponse(response.body,{ headers:{'Content-Type':'text/event-stream','Cache-Control':'private, no-store','X-Accel-Buffering':'no'} })
    }
    const query = request.method === 'GET' && new RegExp(`^(organizations|organizations/${uuid}/leagues|(leagues|organizations)/${uuid}/seasons|organizations/${uuid}/(teams|venues|players|activity)|season-teams/${uuid}/roster|seasons/${uuid}/(games|teams|standings|dashboard)|seasons/${uuid}/reports/(schedule|standings|player-stats)|games/${uuid}/reports/scoresheet)$`).test(route) ? request.nextUrl.search : ''
    const upstream = await apiFetch(`/league/${route}${query}`, { method: request.method, headers: { authorization: `Bearer ${access}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body })
    if (upstream.status === 429) return rateLimitResponse(upstream)
    const data = await upstream.json().catch(() => ({})) as { message?: string | string[]; code?: string }
    if (!upstream.ok) {
      const status = upstream.status >= 500 ? 503 : upstream.status
      if (status === 403 && data.code === 'ORGANIZATION_SUSPENDED') {
        return NextResponse.json({ error: 'Organization access is suspended.', code: data.code }, { status, headers: { 'Cache-Control': 'no-store' } })
      }
      const message = status === 400 || status === 409 ? (Array.isArray(data.message) ? data.message.join('. ') : data.message) : undefined
      return NextResponse.json({ error: message || (status === 401 ? 'Not authenticated' : status === 403 ? 'Access denied' : status === 404 ? 'Not found' : 'Service unavailable') }, { status, headers: { 'Cache-Control': 'no-store' } })
    }
    if (upstream.status === 204) return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
    return NextResponse.json(data, { status: upstream.status, headers: { 'Cache-Control': 'no-store' } })
  } catch { return NextResponse.json({ error: 'Service unavailable' }, { status: 503 }) }
}

export const GET = forward
export const POST = forward
export const PATCH = forward
export const DELETE = forward
