export function retryAfterSeconds(response: Response): number | undefined {
  const value = response.headers.get('Retry-After')
  if (!value || !/^\d+$/.test(value)) return
  const seconds = Number(value)
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : undefined
}

export function rateLimitMessage(seconds?: number) {
  const wait = seconds ? `in ${seconds} second${seconds === 1 ? '' : 's'}` : 'shortly'
  return `Too many requests. Please try again ${wait}.`
}

export class RateLimitError extends Error {
  readonly status = 429
  readonly retryAfterSeconds?: number

  constructor(response: Response) {
    const seconds = retryAfterSeconds(response)
    super(rateLimitMessage(seconds))
    this.retryAfterSeconds = seconds
  }
}

// Forward only the API's wait time. Upstream error bodies may contain internal details.
export function rateLimitResponse(upstream: Response) {
  const seconds = retryAfterSeconds(upstream)
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  if (seconds) headers.set('Retry-After', String(seconds))
  return Response.json({ error: rateLimitMessage(seconds), retryAfterSeconds: seconds }, { status: 429, headers })
}
