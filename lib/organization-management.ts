import { queryOptions, type QueryClient } from '@tanstack/react-query'
import { leagueRequest } from '@/lib/league-client'
import type { Organization } from '@/lib/organization-selection'

type DeliveryStatus = 'pending' | 'sent' | 'failed'
type StaffMember = { id: string; userId: string; name: string | null; email: string; createdAt: string }
type StaffInvitation = {
  id: string
  email: string
  createdAt: string
  expiresAt: string
  status: 'pending' | 'expired'
  deliveryStatus: DeliveryStatus
}
type StaffList = { members: StaffMember[]; invitations: StaffInvitation[] }
export type InvitationRequest = { email: string; invitationId?: string }
export type StaffRemoval = { kind: 'invitation' | 'member'; id: string; email: string }

export function canManageStaff(organization?: Organization) {
  return organization?.role === 'owner' && organization.capabilities.manageStaff
}

// Both the staff list and activity history change when access changes.
const managementKey = (id: string) => ['organization-management', id] as const
const staffPath = (id: string) => `organizations/${id}/staff`

function invalidateManagement(client: QueryClient, id: string) {
  return client.invalidateQueries({ queryKey: managementKey(id) })
}

export function staffQuery(client: QueryClient, id: string) {
  return queryOptions({
    queryKey: [...managementKey(id), 'staff'],
    queryFn: ({ signal }) => leagueRequest<StaffList>(staffPath(id), client, 'GET', undefined, { signal }),
    // Recheck on focus and discard private addresses when leaving the owner view.
    staleTime: 0, gcTime: 0, retry: false,
  })
}

export async function sendStaffInvitation(client: QueryClient, id: string, request: InvitationRequest) {
  const path = `${staffPath(id)}/invitations`
  const result = request.invitationId
    ? await leagueRequest<{ deliveryStatus: DeliveryStatus }>(`${path}/${request.invitationId}/resend`, client, 'POST', {})
    : await leagueRequest<{ deliveryStatus: DeliveryStatus }>(path, client, 'POST', { email: request.email })
  await invalidateManagement(client, id)
  return result
}

export async function removeStaffAccess(client: QueryClient, id: string, target: StaffRemoval) {
  const path = target.kind === 'invitation' ? `${staffPath(id)}/invitations` : staffPath(id)
  await leagueRequest(`${path}/${target.id}`, client, 'DELETE')
  await invalidateManagement(client, id)
}

type ActivityItem = { id: string; actorName: string | null; action: string; recordId: string | null; createdAt: string }
type ActivityPage = { items: ActivityItem[]; total: number; page: number; pageSize: number }

export function activityQuery(client: QueryClient, id: string, page: number, pageSize: number) {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
  return queryOptions({
    queryKey: [...managementKey(id), 'activity', page, pageSize],
    queryFn: ({ signal }) => leagueRequest<ActivityPage>(`organizations/${id}/activity?${params}`, client, 'GET', undefined, { signal }),
    // Other staff can add entries while this page is closed or in the background.
    staleTime: 0, gcTime: 0, retry: false,
  })
}
