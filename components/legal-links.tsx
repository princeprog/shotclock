import Link from 'next/link'
import { websiteUrl } from '@/lib/league-website'

const policies = [
  ['terms', 'Terms of service'],
  ['privacy', 'Privacy notice'],
  ['children', 'Players and guardians'],
  ['dpa', 'Organizer agreement'],
  ['retention', 'Data retention'],
  ['requests', 'How to make a request'],
] as const

export function LegalLinks({ organizer = false, account = false }: { organizer?: boolean; account?: boolean }) {
  return (
    <nav aria-label="Legal and privacy" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
      {policies.slice(0, organizer ? policies.length : 3).map(([slug, label]) => (
        <a key={slug} href={websiteUrl() + '/legal/' + slug} target="_blank" rel="noopener noreferrer"
          className="underline underline-offset-4 hover:text-foreground">
          {label}<span className="sr-only"> (opens in a new tab)</span>
        </a>
      ))}
      {account && <>
        <Link href="/terms" className="underline underline-offset-4 hover:text-foreground">Review my acceptance</Link>
        <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">My privacy requests</Link>
      </>}
    </nav>
  )
}
