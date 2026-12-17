'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useWorkspace } from '@/components/workspace-context'
import { leagueRequest } from '@/lib/league-client'
import { setupView, type OrganizationSetupData, type SetupAction } from '@/lib/organization-setup'

// The selected organization's setup progress, shared by the sidebar, Overview and the setup page.
export function useOrganizationSetup() {
  const client = useQueryClient()
  const { organization } = useWorkspace()
  const path = `organizations/${organization?.id ?? ''}/setup`
  const query = useQuery({ queryKey: ['league', path], queryFn: () => leagueRequest<OrganizationSetupData>(path, client), enabled: !!organization, retry: false })
  const action = useMutation({ mutationFn: (value: SetupAction) => leagueRequest<OrganizationSetupData>(path, client, 'PATCH', { action: value }) })
  return { query, action, view: query.data ? setupView(query.data) : null }
}
