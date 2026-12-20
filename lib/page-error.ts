import { safePath } from './feedback.ts'

// Page errors are reported once per error, best effort and without refreshing the session, so an error
// page never redirects. The API removes contact details and tokens and groups repeats under one reference.
export type PageError = { name: string; message: string; page: string; stack?: string }

const NAME = /^[\w$.]{1,100}$/

export function pageErrorBody(error: { name?: string; message?: string; stack?: string }, pathname: string): PageError {
  return {
    name: error.name && NAME.test(error.name) ? error.name : 'Error',
    message: (error.message?.trim() || 'Unknown error').slice(0, 1000),
    page: safePath(pathname) ?? '/',
    ...(error.stack ? { stack: error.stack.slice(0, 4000) } : {}),
  }
}

export function validPageError(value: unknown): value is PageError {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const { name, message, page, stack, ...rest } = value as Record<string, unknown>
  return (
    !Object.keys(rest).length &&
    typeof name === 'string' && NAME.test(name) &&
    typeof message === 'string' && message.length >= 1 && message.length <= 1000 &&
    typeof page === 'string' && safePath(page) === page &&
    (stack === undefined || (typeof stack === 'string' && stack.length >= 1 && stack.length <= 4000))
  )
}

const reported = new WeakMap<object, Promise<string | null>>()

export function reportPageError(error: Error, pathname: string, send: typeof fetch = fetch): Promise<string | null> {
  const existing = reported.get(error)
  if (existing) return existing
  const pending = send('/api/support/errors', {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Shotclock' },
    body: JSON.stringify(pageErrorBody(error, pathname)),
  })
    .then(async (response) => (response.ok ? ((await response.json()) as { reference?: unknown }).reference : null))
    .then((reference) => (typeof reference === 'string' && /^ERR-[0-9A-F]{8}$/.test(reference) ? reference : null))
    .catch(() => null)
  reported.set(error, pending)
  return pending
}
