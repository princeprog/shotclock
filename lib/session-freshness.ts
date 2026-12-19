import { resolveSelectedOrganization, type Organization } from './organization-selection.ts'

// A tab's selection is a preference. Only the freshly authorized list can grant entry.
export function workspaceEntry<T extends Pick<Organization, 'id' | 'suspended_at'>>(
  organizations: T[], selectedId: string, storedId: string,
) {
  if (selectedId || storedId) {
    const organization = resolveSelectedOrganization(organizations, selectedId, storedId)
    return organization ? { kind: 'keep', organization } as const : { kind: 'revoked' } as const
  }
  const active = organizations.filter(item => item.suspended_at == null)
  return active.length === 1 ? { kind: 'select', organization: active[0] } as const : { kind: 'choose' } as const
}

// Older tabs may still have the former idle marker. Invitation acceptance also calls this.
export function markWorkspaceFresh() {
  try { window.sessionStorage.removeItem('shotclock:last-activity') } catch { /* Storage is optional. */ }
}
