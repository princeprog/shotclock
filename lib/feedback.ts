// Feedback labels, types and the validation shared by the form and the same-origin gateway.
export const feedbackKinds = {
  problem: { label: 'Something isn’t working', short: 'Problem' },
  suggestion: { label: 'Suggest an improvement', short: 'Suggestion' },
  question: { label: 'Ask a question', short: 'Question' },
} as const

export const feedbackImpacts = {
  blocking: 'It stopped a game or blocks my work',
  major: 'It slows me down, but I have a workaround',
  minor: 'It’s minor or cosmetic',
} as const

export const feedbackStatuses = {
  new: 'Received',
  reviewing: 'Under review',
  planned: 'Planned',
  resolved: 'Resolved',
  declined: 'Closed',
} as const

export type FeedbackKind = keyof typeof feedbackKinds
export type FeedbackImpact = keyof typeof feedbackImpacts
export type FeedbackStatus = keyof typeof feedbackStatuses
export type FeedbackContext = { page?: string; browser?: string; viewport?: string; online?: boolean; errorReference?: string; release?: string }
export type FeedbackInput = { kind: FeedbackKind; impact?: FeedbackImpact; summary: string; details: string; organizationId?: string; context?: FeedbackContext }
export type FeedbackEvent = { id: string; author: 'operator' | 'submitter'; kind: 'change' | 'reply' | 'comment'; body: string | null; status: FeedbackStatus | null; created_at: string }
export type FeedbackItem = {
  id: string
  reference: string
  kind: FeedbackKind
  impact: FeedbackImpact | null
  summary: string
  details: string
  status: FeedbackStatus
  created_at: string
  updated_at: string
  closed_at: string | null
  events: FeedbackEvent[]
}
export type FeedbackHistory = { items: FeedbackItem[]; hasMore: boolean }
export type FeedbackReceipt = { id: string; reference: string; status: FeedbackStatus }

export const limits = { summary: [3, 140], details: [1, 4000], comment: [1, 2000] } as const
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const REFERENCE = /^[\w-]{1,64}$/
const RELEASE = /^[\w.+-]{1,64}$/

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

// A path only: query strings and fragments can hold search terms or tokens, so they never leave the browser.
export function safePath(value: unknown) {
  if (typeof value !== 'string') return undefined
  const path = value.split(/[?#]/)[0]
  return /^\/[^\s?#]{0,199}$/.test(path) && !path.startsWith('//') ? path : undefined
}

export function safeReference(value: unknown) {
  return typeof value === 'string' && REFERENCE.test(value) ? value : undefined
}

const within = (value: unknown, [min, max]: readonly [number, number]) =>
  typeof value === 'string' && value.trim().length >= min && value.length <= max

function validContext(value: unknown): value is FeedbackContext {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Object.entries(value).every(([key, item]) => {
    switch (key) {
      case 'page': return safePath(item) === item
      case 'browser': return typeof item === 'string' && item.length >= 1 && item.length <= 300
      case 'viewport': return typeof item === 'string' && /^\d{2,5}x\d{2,5}$/.test(item)
      case 'online': return typeof item === 'boolean'
      case 'errorReference': return safeReference(item) === item
      case 'release': return typeof item === 'string' && RELEASE.test(item)
      default: return false
    }
  })
}

export function validFeedback(value: unknown): value is FeedbackInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const allowed = ['kind', 'impact', 'summary', 'details', 'organizationId', 'context']
  const input = value as Record<string, unknown>
  if (Object.keys(input).some((key) => !allowed.includes(key))) return false
  if (typeof input.kind !== 'string' || !Object.hasOwn(feedbackKinds, input.kind)) return false
  if (input.impact !== undefined && (input.kind !== 'problem' || typeof input.impact !== 'string' || !Object.hasOwn(feedbackImpacts, input.impact))) return false
  if (input.organizationId !== undefined && !isUuid(input.organizationId)) return false
  if (input.context !== undefined && !validContext(input.context)) return false
  return within(input.summary, limits.summary) && within(input.details, limits.details)
}

export function validComment(value: unknown): value is { body: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const keys = Object.keys(value)
  return keys.length === 1 && keys[0] === 'body' && within((value as { body: unknown }).body, limits.comment)
}

// Page and device details that help the operator reproduce a problem. Each value is checked like the API does.
export function feedbackContext({ pathname, userAgent, width, height, online, errorReference, release }: {
  pathname: string; userAgent: string; width: number; height: number; online: boolean; errorReference?: string; release?: string
}): FeedbackContext {
  const context: FeedbackContext = { online }
  const page = safePath(pathname)
  if (page) context.page = page
  if (userAgent) context.browser = userAgent.slice(0, 300)
  const viewport = `${Math.round(width)}x${Math.round(height)}`
  if (/^\d{2,5}x\d{2,5}$/.test(viewport)) context.viewport = viewport
  if (safeReference(errorReference)) context.errorReference = errorReference
  if (release && RELEASE.test(release)) context.release = release
  return context
}
