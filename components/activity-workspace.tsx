'use client'

import { useRef, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { HistoryIcon, RotateCwIcon } from 'lucide-react'
import { DataPagination } from '@/components/data-pagination'
import { LoadError, OrganizationManagement } from '@/components/organization-management'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { activityQuery } from '@/lib/organization-management'
import type { Organization } from '@/lib/organization-selection'

const timestamp = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const actionLabels = new Map([
  ['roster.imported', 'Roster import saved'],
  ['report.exported', 'Report exported'],
  ['staff.invited', 'Staff invitation created'],
  ['staff.resent', 'Staff invitation resent'],
  ['staff.cancelled', 'Staff invitation revoked'],
  ['staff.accepted', 'Staff invitation accepted'],
  ['staff.removed', 'Admin access removed'],
  ['roster.removed', 'Player removed from roster'],
])

function actionLabel(action: string) {
  const words = action.replace(/[._-]+/g, ' ').trim()
  return actionLabels.get(action) ?? words.charAt(0).toUpperCase() + words.slice(1)
}

export function ActivityWorkspace() {
  return <OrganizationManagement section="activity" content={ActivityList} />
}

function ActivityList({ organization }: { organization: Organization }) {
  const client = useQueryClient()
  const heading = useRef<HTMLHeadingElement>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const activity = useQuery({
    ...activityQuery(client, organization.id, page, pageSize),
    placeholderData: keepPreviousData,
  })

  if (activity.isPending) return <div role="status" aria-label="Loading activity"><Skeleton className="h-64 w-full" /></div>
  if (activity.isError) return <LoadError subject="activity" error={activity.error} retry={() => void activity.refetch()} />

  const data = activity.data
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize))
  function goToPage(next: number, size = pageSize) {
    setPage(next)
    setPageSize(size)
    heading.current?.focus()
  }

  return <Card className="gap-0 pb-0">
    <CardHeader className="items-center border-b">
      <CardTitle className="row-span-2"><h3 tabIndex={-1} ref={heading} className="w-fit scroll-mt-6 rounded-xs tabular-nums focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
        {data.total} {data.total === 1 ? 'change' : 'changes'}
      </h3></CardTitle>
      <CardAction>
        <Button variant="outline" disabled={activity.isFetching} onClick={() => void activity.refetch()}>
          <RotateCwIcon data-icon="inline-start" aria-hidden="true" />{activity.isFetching ? 'Loading…' : 'Refresh'}
        </Button>
      </CardAction>
    </CardHeader>
    <CardContent className="gap-0 px-0" aria-busy={activity.isFetching}>
      {data.items.length === 0 ? <Empty className="px-4 py-10 sm:py-14">
        <EmptyHeader>
          <EmptyMedia variant="icon"><HistoryIcon aria-hidden="true" /></EmptyMedia>
          <EmptyTitle>No activity yet</EmptyTitle>
          <EmptyDescription>Changes in {organization.name} will appear here.</EmptyDescription>
        </EmptyHeader>
      </Empty> : <ol aria-label="Organization activity" className="divide-y">
        {data.items.map((item) => <li key={item.id} className="flex flex-col gap-2 px-4 py-4 wrap-anywhere sm:flex-row sm:items-center sm:gap-6 sm:px-6">
          <div className="grid min-w-0 flex-1 gap-1 lg:grid-cols-2 lg:items-center lg:gap-6">
            <div>
              <p className="font-medium">{actionLabel(item.action)}</p>
              <p className="text-muted-foreground">{item.actorName?.trim() || 'Unknown user'}</p>
            </div>
            {item.recordId && <p className="text-xs text-muted-foreground">Record ID <span className="font-mono select-all">{item.recordId}</span></p>}
          </div>
          <time dateTime={item.createdAt} className="shrink-0 text-xs text-muted-foreground tabular-nums">{timestamp.format(new Date(item.createdAt))}</time>
        </li>)}
      </ol>}
      {data.total > 10 && <div className="[&_nav]:flex-wrap max-sm:[&_nav>span:first-child]:sr-only">
        <DataPagination meta={{ page: data.page, pageSize: data.pageSize, total: data.total, totalPages }}
          onPageChange={goToPage} onPageSizeChange={(size) => goToPage(1, size)} />
      </div>}
    </CardContent>
  </Card>
}
