import { signInDestination } from './organization-navigation.ts'

type InvitationStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const key = 'shotclock:pending-invitation'
const maxAgeMs = 7 * 24 * 60 * 60 * 1000

function browserStorage(): InvitationStorage | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    const storage = window.sessionStorage
    // One-time migration for links opened before invitation-only registration.
    try {
      const legacy = window.localStorage.getItem(key)
      if (legacy) {
        if (!storage.getItem(key)) storage.setItem(key, legacy)
        window.localStorage.removeItem(key)
      }
    } catch { /* Tab storage may still be available. */ }
    return storage
  } catch { return undefined }
}

// Keep the fragment in this tab through sign-in and session restoration.
export function savePendingInvitation(token: string, now = Date.now(), storage = browserStorage()) {
  try { storage?.setItem(key, JSON.stringify({ token, savedAt: now })) } catch { /* The link still works in this tab. */ }
}

export function readPendingInvitation(now = Date.now(), storage = browserStorage()): string | null {
  try {
    const value: unknown = JSON.parse(storage?.getItem(key) ?? 'null')
    const saved = value && typeof value === 'object' ? value as { token?: unknown; savedAt?: unknown } : {}
    if (typeof saved.token === 'string' && typeof saved.savedAt === 'number' && now - saved.savedAt < maxAgeMs) return saved.token
    storage?.removeItem(key)
  } catch { /* Unreadable storage means there is no pending invitation. */ }
  return null
}

export function clearPendingInvitation(storage = browserStorage()) {
  try { storage?.removeItem(key) } catch { /* Nothing to clear. */ }
}

// Login and session restoration share the same precedence. Never copy an invitation fragment.
export function pathAfterSignIn(storage = browserStorage(), location: Pick<Location, 'pathname' | 'search' | 'hash'> | undefined = typeof window === 'undefined' ? undefined : window.location) {
  if (readPendingInvitation(Date.now(), storage)) return '/invitations/accept'
  if (location?.pathname !== '/login') return '/organizations'
  const targets = new URLSearchParams(location.search).getAll('returnTo')
  return signInDestination(targets.length === 1 ? targets[0] : null, location.hash)
}

