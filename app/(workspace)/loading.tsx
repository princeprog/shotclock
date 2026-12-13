import { Skeleton } from '@/components/ui/skeleton'

export default function WorkspaceLoading() {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-8 p-4 md:p-8">
      <span role="status" className="sr-only">Loading workspace page…</span>
      <div aria-hidden="true" className="flex flex-col gap-2 border-b pb-6">
        <Skeleton className="h-8 w-44 motion-reduce:animate-none" />
        <Skeleton className="h-5 w-full max-w-md motion-reduce:animate-none" />
      </div>
      <Skeleton aria-hidden="true" className="h-60 w-full rounded-xl motion-reduce:animate-none" />
    </div>
  )
}
