'use client'

import { useEffect, useState } from 'react'
import { connectionStatus } from '@/lib/live-timing'

export function LiveConnectionStatus({ online, pending, failed, receivedAt, runningLocally, minimal = false }: {
  online: boolean; pending: number; failed: boolean; receivedAt?: number; runningLocally: boolean; minimal?: boolean
}) {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const status = connectionStatus({ online, pending, failed, receivedAt, now })
  if (minimal) return <div className="flex min-w-0 flex-col gap-1" title={status.lastSync}>
    <span role="status" className="inline-flex items-center gap-3"><span aria-hidden="true" className={`size-3.5 shrink-0 rounded-full ${status.confirmed ? 'bg-green-600' : 'bg-amber-600'}`} />{status.label}</span>
    <span className="sr-only">{status.lastSync}</span>
    {!status.confirmed && runningLocally && <span className="text-sm text-muted-foreground">Clocks running locally</span>}
  </div>
  return <div className="flex flex-col items-end gap-1 text-xs">
    <span role="status" className={`rounded-full px-2.5 py-1 font-semibold ${status.confirmed ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200' : 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200'}`}>{status.label}</span>
    <span className="text-muted-foreground">{status.lastSync}</span>
    {!status.confirmed && runningLocally && <span className="text-amber-700 dark:text-amber-300">Clocks running locally</span>}
  </div>
}
