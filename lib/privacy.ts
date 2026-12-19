export type Acceptance = {
  userId: string
  termsVersion: string
  noticeVersion: string
  acceptedAt: string | null
}

export function validAcceptance(data: unknown, userId: string): data is Acceptance {
  if (!data || typeof data !== 'object') return false
  const record = data as Partial<Acceptance>
  return (
    record.userId === userId &&
    typeof record.termsVersion === 'string' &&
    !!record.termsVersion.trim() &&
    typeof record.noticeVersion === 'string' &&
    !!record.noticeVersion.trim() &&
    (record.acceptedAt === null ||
      (typeof record.acceptedAt === 'string' && Number.isFinite(Date.parse(record.acceptedAt))))
  )
}

export const requestKinds = {
  access: 'Access my information',
  rectification: 'Correct inaccurate information',
  withdrawal: 'Withdraw consent',
  deletion: 'Delete information',
}

export const requestStatuses = {
  pending_verification: 'Awaiting verification',
  verified: 'Verified',
  restricted: 'Processing restricted',
  resolved: 'Resolved',
  declined: 'Declined',
}

export type PrivacyHistory = {
  items: {
    id: string
    subject: 'account' | 'player'
    kind: keyof typeof requestKinds
    status: keyof typeof requestStatuses
    details: string
    resolution: string | null
    created_at: string
  }[]
  hasMore: boolean
}
