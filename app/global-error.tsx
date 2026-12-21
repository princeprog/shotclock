'use client'

import { useEffect, useState } from 'react'
import { reportPageError } from '@/lib/page-error'
import './globals.css'

// Replaces the root layout when it fails, so it renders its own document and avoids app providers.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [reference, setReference] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    void reportPageError(error, window.location.pathname).then((value) => { if (current) setReference(value) })
    return () => { current = false }
  }, [error])
  const code = reference ?? error.digest
  return <html lang="en">
    <body className="antialiased">
      <main className="mx-auto flex min-h-svh w-full max-w-xl flex-col justify-center gap-6 px-6 sm:px-8">
        <p className="text-sm font-medium text-[#A64320]">{code ? `Shotclock · Reference ${code}` : 'Shotclock'}</p>
        <div className="flex flex-col gap-3"><h1 className="text-3xl font-semibold tracking-tight">Something went wrong</h1><p className="text-muted-foreground">Shotclock couldn’t load. Try again in a moment. If it keeps happening, report it and include the reference.</p></div>
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" onClick={reset} className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">Try again</button>
          <a href={'/feedback' + (code ? '?ref=' + encodeURIComponent(code) : '')} className="text-sm font-medium underline underline-offset-4">Report this problem</a>
        </div>
      </main>
    </body>
  </html>
}
