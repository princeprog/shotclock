import { isManagementSection } from './workspace-navigation.ts'

const localOrigin = 'https://shotclock.invalid'
const uuid = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'
const roster = new RegExp(`^/manage/rosters/(${uuid})$`)
const game = new RegExp(`^/scorekeeping/games/(${uuid})(/clock)?$`)

export function shouldChooseOrganization(status: 'pending' | 'error' | 'success', fetchStatus: 'fetching' | 'paused' | 'idle', hasOrganization: boolean): boolean {
  return status === 'success' && fetchStatus === 'idle' && !hasOrganization
}

function sensitive(params: URLSearchParams) {
  return Array.from(params.keys()).some(key => /^(?:token|access[_-]?token|refresh[_-]?token|password)$/i.test(key))
}

function localUrl(value: string | null, hash = '') {
  if (!value || value[0] !== '/' || value[1] === '/' || /[\\\u0000-\u001f\u007f]/.test(value)) return
  try {
    const url = new URL(value, localOrigin)
    if (url.origin !== localOrigin || url.pathname !== value.split(/[?#]/, 1)[0]) return
    if (sensitive(url.searchParams) || sensitive(new URLSearchParams(url.hash.slice(1)))) return
    // A server redirect can't see the fragment. Browsers carry it over to the login page.
    if (!url.hash && hash.startsWith('#') && !sensitive(new URLSearchParams(hash.slice(1)))) url.hash = hash
    return url
  } catch { return }
}

// This allowlist only identifies possible destinations. Access still comes from fresh API results.
export function returnDestination(value: string | null, hash = '') {
  const url = localUrl(value, hash)
  if (!url) return
  const { pathname } = url
  const path = pathname + url.search + url.hash
  if (pathname === '/account') return { kind: 'account', path } as const
  const match = game.exec(pathname)
  if (pathname === '/scorekeeping' || match) {
    return { kind: 'scorekeeping', path, gameId: match?.[1], permission: match?.[2] ? 'clock' : 'score' } as const
  }
  const rosterId = roster.exec(pathname)?.[1]
  const section = /^\/manage\/([^/]+)$/.exec(pathname)?.[1]
  if (pathname === '/' || pathname === '/setup' || pathname === '/manage/games/generate' ||
    rosterId || section === 'staff' || section === 'activity' || section === 'consent' || section === 'player-stats' || (section && isManagementSection(section))) {
    return { kind: 'workspace', path, rosterId, ownerOnly: section === 'staff' } as const
  }
}

export function organizationReturnPath(value: string | null, organization?: { id: string; role: string }, rosterOrganizationId?: string, hash = '') {
  const target = returnDestination(value, hash)
  if (target?.kind !== 'workspace') return '/'
  if (target.ownerOnly && organization?.role !== 'owner') return '/'
  if (target.rosterId && (!rosterOrganizationId || rosterOrganizationId !== organization?.id)) return '/'
  return target.path
}

export function organizationPickerUrl(path: string): string {
  const target = returnDestination(path)
  if (!target) return '/organizations'
  if (target.kind === 'account') return target.path
  return `/organizations?${new URLSearchParams({ returnTo: target.path })}`
}

function loginTarget(value: string | null, hash = '') {
  const url = localUrl(value, hash)
  if (url?.pathname !== '/organizations') return returnDestination(value, hash)?.path
  if (url.searchParams.get('manage') === '1') return '/organizations?manage=1'
  return returnDestination(url.searchParams.get('returnTo'), url.hash)?.path
}

export function loginUrl(value: string | null) {
  const returnTo = loginTarget(value)
  return returnTo ? `/login?${new URLSearchParams({ returnTo })}` : '/login'
}

export function signInDestination(value: string | null, hash = '') {
  const target = loginTarget(value, hash)
  return target === '/organizations?manage=1' ? target : organizationPickerUrl(target ?? '')
}
