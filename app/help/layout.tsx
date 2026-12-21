import type { ReactNode } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { ShotclockLogo } from '@/components/shotclock-logo'
import { Button } from '@/components/ui/button'

// Help is readable before signing in, so officials can prepare from an invitation, but it stays out of search engines.
export const metadata: Metadata = { robots: { index: false, follow: false } }

export default function HelpLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:h-20 sm:px-8">
          <Link href="/help" className="flex items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
            <ShotclockLogo />
            <span className="border-l pl-3 text-sm font-medium whitespace-nowrap text-muted-foreground max-sm:sr-only">Help Center</span>
          </Link>
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/" />}>Go to Shotclock</Button>
        </div>
      </header>
      <div className="flex-1">{children}</div>
    </div>
  )
}
