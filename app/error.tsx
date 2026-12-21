'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { StatusPage } from '@/components/status-page'
import { SupportDetails } from '@/components/support-contact'
import { Button } from '@/components/ui/button'
import { reportPageError } from '@/lib/page-error'

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const pathname = usePathname()
  const [reference, setReference] = useState<string | null>(null)
  useEffect(() => {
    console.error(error)
    let current = true
    void reportPageError(error, pathname).then((value) => { if (current) setReference(value) })
    return () => { current = false }
  }, [error, pathname])
  // Prefer the API reference, which Super Admin can look up. The digest identifies server logs.
  const code = reference ?? error.digest
  const report = '/feedback?' + new URLSearchParams({ from: pathname, ...(code ? { ref: code } : {}) })
  return <StatusPage code={code ? `Reference ${code}` : 'Error'} title="Something went wrong" description="The page couldn’t load. Try again, or head back to the overview. If it keeps happening, report it and include the reference above.">
    <Button onClick={reset}>Try again</Button>
    <Button variant="outline" nativeButton={false} render={<Link href="/" />}>Go to overview</Button>
    <Button variant="ghost" nativeButton={false} render={<Link href={report} />}>Report this problem</Button>
    <div className="w-full border-t pt-5"><SupportDetails urgent /></div>
  </StatusPage>
}
