import type { QueryClient } from '@tanstack/react-query'
import { leagueRequest } from '@/lib/league-client'
import { resolveZonedTime } from '@/lib/league-time'

export const publicationFields = {
  name: 'Player name',
  jersey: 'Jersey number',
  stats: 'Game statistics',
  plays: 'Play attribution',
} as const

type Field = keyof typeof publicationFields
export type ConsentPlayer = {
  playerId: string
  name: string
  team: string
  needsGuardian: boolean
  consentId: string | null
  approvedFields: Field[] | null
  allowDownloads: boolean
  authority: 'adult' | 'guardian' | null
  consentDate: string | null
  evidenceReference: string | null
  expiresAt: string | null
  withdrawnAt: string | null
}

export function consentStatus(player: ConsentPlayer, now: number) {
  if (!player.consentId) return 'No consent'
  if (player.withdrawnAt) return 'Withdrawn'
  return player.expiresAt && Date.parse(player.expiresAt) > now ? 'Active' : 'Expired'
}

const path = (seasonId: string) => `seasons/${seasonId}/consents`

export function consentQuery(client: QueryClient, seasonId: string) {
  const resource = path(seasonId)
  return {
    queryKey: ['league', resource],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      leagueRequest<{ today: string; players: ConsentPlayer[] }>(resource, client, 'GET', undefined, { signal }),
    // Discard private references on navigation. Recheck for external withdrawals and expiry.
    gcTime: 0,
    retry: false,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  }
}

export function canApproveReports(fields: FormDataEntryValue[]) {
  return fields.includes('name') && fields.includes('stats')
}

export function recordData(player: ConsentPlayer, form: FormData, zone: string, now: number) {
  const approvedFields = form.getAll('approvedFields').filter((key): key is Field =>
    typeof key === 'string' && Object.hasOwn(publicationFields, key))
  if (!approvedFields.length) throw new Error('Select at least one approved field.')
  const allowDownloads = form.get('allowDownloads') === 'true'
  if (allowDownloads && !canApproveReports(approvedFields)) {
    throw new Error('Shareable reports require permission for player name and game statistics.')
  }
  const authority = form.get('authority')
  if (authority !== 'guardian' && (player.needsGuardian || authority !== 'adult')) {
    throw new Error('Choose who gave consent. A guardian must give consent for minors.')
  }
  const evidenceReference = String(form.get('evidenceReference') ?? '').trim()
  if (!evidenceReference) throw new Error('Enter the reference for the signed record.')
  const expiresAt = resolveZonedTime(String(form.get('expiry')), zone)
  if (!expiresAt || Date.parse(expiresAt) <= now) throw new Error('Choose a future expiry with an unambiguous local time.')
  return { playerId: player.playerId, authority, approvedFields, allowDownloads, consentDate: form.get('consentDate'), evidenceReference, expiresAt }
}

export function saveConsent(client: QueryClient, seasonId: string, data: ReturnType<typeof recordData>) {
  return leagueRequest<{ id: string; allowDownloads: boolean }>(path(seasonId), client, 'POST', data)
}

export function withdrawConsent(client: QueryClient, consentId: string) {
  return leagueRequest<{ withdrawn: true }>(`consents/${consentId}`, client, 'DELETE')
}
