import Link from 'next/link'
import type { ComponentType, ReactNode } from 'react'
import { useWorkspace } from '@/components/workspace-context'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { canManageStaff } from '@/lib/organization-management'
import type { Organization } from '@/lib/organization-selection'

export function LoadError({ subject, error, retry }: { subject: string; error: Error; retry: () => void }) {
  return <Alert variant="destructive">
    <AlertTitle>Couldn’t load {subject}</AlertTitle>
    <AlertDescription>
      <p>{error.message}</p>
      <Button variant="outline" size="sm" className="mt-3" onClick={retry}>Try again</Button>
    </AlertDescription>
  </Alert>
}

// These pages are organization-wide. Mount the data and controls only after checking the selected role.
export function OrganizationManagement({ section, content: Content }: {
  section: 'staff' | 'activity'
  content: ComponentType<{ organization: Organization }>
}) {
  const { organization, organizations } = useWorkspace()
  const staff = section === 'staff'
  let body: ReactNode
  if (organizations.isError) {
    body = <LoadError subject="your organization" error={organizations.error} retry={() => void organizations.refetch()} />
  } else if (organizations.isLoading) {
    body = <div role="status" aria-label="Loading organization"><Skeleton className="h-32 w-full" /></div>
  } else if (!organization) {
    body = <Alert>
      <AlertTitle>Choose an organization</AlertTitle>
      <AlertDescription><Link className="underline" href="/organizations">Choose organization</Link></AlertDescription>
    </Alert>
  } else if (staff && !canManageStaff(organization)) {
    body = <Alert>
      <AlertTitle>Only the organization owner can manage staff</AlertTitle>
      <AlertDescription><Link className="underline" href="/">Back to Overview</Link></AlertDescription>
    </Alert>
  } else {
    body = <>
      <div className="flex flex-col gap-2 border-b pb-6 wrap-anywhere">
        <h2 className="text-2xl font-semibold tracking-tight">{staff ? 'Staff' : 'Activity'}</h2>
        <p className="text-sm text-muted-foreground">{staff
          ? `Invite admins to help manage leagues, teams and games across ${organization.name}.`
          : `Review changes across ${organization.name} and see who made them.`}</p>
      </div>
      <Content key={organization.id} organization={organization} />
    </>
  }
  return <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-8 p-4 md:p-8">{body}</main>
}
