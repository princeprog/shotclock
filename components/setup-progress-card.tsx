'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRightIcon, CheckIcon } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useOrganizationSetup } from '@/lib/use-organization-setup'
import type { SetupStepStatus } from '@/lib/organization-setup'

// One segment per step, so owners can see which steps are done, not only how many.
export function SetupProgressBar({ steps, className }: { steps: { key: string; done: boolean }[]; className?: string }) {
  const done = steps.filter((step) => step.done).length
  return <div role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-valuetext={`${done} of ${steps.length} steps complete`}
    className={cn('grid gap-1', className)} style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
    {steps.map((step) => <span key={step.key} className={cn('h-1.5 rounded-full transition-colors duration-300 ease-out motion-reduce:transition-none', step.done ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-muted')} />)}
  </div>
}

export function SetupStepMark({ status, number }: { status: SetupStepStatus; number: number }) {
  if (status === 'done') return <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-90 motion-safe:duration-150 dark:bg-emerald-950/40 dark:text-emerald-300">
    <CheckIcon aria-hidden="true" className="size-3.5" strokeWidth={2.75} />
  </span>
  return <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-full border bg-background text-xs font-medium tabular-nums',
    status === 'current' ? 'border-primary bg-primary text-primary-foreground' : status === 'locked' ? 'border-dashed text-muted-foreground/70' : 'text-muted-foreground')}>{number}</span>
}

// Overview's reminder while setup is unfinished. It disappears once the owner finishes or skips setup.
export function SetupProgressCard() {
  const { query, action, view } = useOrganizationSetup()
  if (!query.data || !view?.active) return null
  const name = query.data.organization.name
  const next = view.steps.find((step) => step.key === view.next)
  const finish = () => action.mutate('complete', {
    onSuccess: () => toast.success(`${name} is set up.`),
    onError: (error) => toast.error(error.message),
  })

  return <Card className="gap-0 py-0">
    <CardHeader className="border-b py-4 [.border-b]:pb-4">
      <CardTitle><h3 className="text-base font-semibold">{view.ready ? `${name} is ready` : `Finish setting up ${name}`}</h3></CardTitle>
      <CardDescription>{view.done} of {view.total} steps complete</CardDescription>
      {!view.ready && <CardAction><Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/setup" />}>All steps</Button></CardAction>}
    </CardHeader>
    <CardContent className="flex flex-col gap-5 py-5">
      <SetupProgressBar steps={view.steps} />
      {view.ready || !next
        ? <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <SetupStepMark status="done" number={view.total} />
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">Every step is done. Finish setup to hide this checklist.</p>
          <Button className="self-start sm:self-center" disabled={action.isPending} onClick={finish}>{action.isPending ? 'Finishing…' : 'Finish setup'}</Button>
        </div>
        : <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <SetupStepMark status="current" number={next.number} />
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="font-medium">{next.title}</p>
              <p className="text-sm text-muted-foreground">{next.description}</p>
            </div>
          </div>
          <Button className="self-start sm:self-center" nativeButton={false} render={<Link href={`/setup?step=${next.key}`} />}>Continue setup<ArrowRightIcon data-icon="inline-end" /></Button>
        </div>}
    </CardContent>
  </Card>
}

// Shown on Overview after setup was skipped, so owners can pick it up again.
export function ResumeSetupButton() {
  const router = useRouter()
  const { action, view } = useOrganizationSetup()
  if (!view?.dismissed) return null
  return <Button variant="outline" disabled={action.isPending} onClick={() => action.mutate('resume', { onSuccess: () => router.push('/setup'), onError: (error) => toast.error(error.message) })}>
    {action.isPending ? 'Opening setup…' : 'Resume setup'}
  </Button>
}
