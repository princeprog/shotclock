type SelectionStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const key = 'shotclock:selected-organization'
const eventName = 'shotclock:organization-change'

export type Organization = {
  id: string
  name: string
  suspended_at: string | null
  role: 'owner' | 'admin'
  capabilities: { manageStaff: boolean; publish: boolean; deletePermanently: boolean; renameOrganization: boolean }
}

export function hasOfficialAssignment(leagues: { role: string }[]) {
  return leagues.some(({ role }) => role === 'scorekeeper' || role === 'statistician' || role === 'timekeeper')
}

export function organizationAccess<T extends Pick<Organization, 'id' | 'name' | 'suspended_at'>>(organizations: T[], scorekeeping?: { leagues: { role: string }[]; suspendedCount: number }) {
  const active = organizations.filter((item) => item.suspended_at == null)
  const restricted = active.length < organizations.length || (scorekeeping?.suspendedCount ?? 0) > 0
  const assigned = scorekeeping && hasOfficialAssignment(scorekeeping.leagues)
  const destination = active.length === 1 ? 'enter' : active.length ? 'choose' : !scorekeeping ? 'loading'
    : assigned ? 'scorekeeping' : restricted ? 'restricted' : 'unassigned'
  return { active, restricted, destination }
}

export function resolveSelectedOrganization<T extends { id: string; suspended_at?: string | null }>(organizations: T[], selectedId: string, storedId: string): T | undefined {
  const id = selectedId || storedId
  return organizations.find((organization) => organization.id === id && organization.suspended_at == null)
}

function browserStorage(): SelectionStorage | undefined {
  try { return typeof window === 'undefined' ? undefined : window.sessionStorage } catch { return undefined }
}

export function readOrganizationSelection(storage = browserStorage()): string {
  try { return storage?.getItem(key) ?? '' } catch { return '' }
}

export function saveOrganizationSelection(id: string, storage = browserStorage()): void {
  try { storage?.setItem(key, id) } catch { /* Selection remains available in Redux. */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(eventName))
}

export function clearOrganizationSelection(storage = browserStorage()): void {
  try { storage?.removeItem(key) } catch { /* Storage may be unavailable. */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(eventName))
}

export function subscribeOrganizationSelection(callback: () => void): () => void {
  window.addEventListener(eventName, callback)
  window.addEventListener('storage', callback)
  return () => { window.removeEventListener(eventName, callback); window.removeEventListener('storage', callback) }
}
