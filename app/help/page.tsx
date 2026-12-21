import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRightIcon } from 'lucide-react'
import { AudienceList } from '@/components/help-content'
import { HelpSearch } from '@/components/help-search'
import { SupportDetails } from '@/components/support-contact'
import { categoryTitles, type HelpCategory } from '@/lib/help'
import { helpArticles } from '@/lib/help-articles'

export const metadata: Metadata = { title: 'Help Center · Shotclock' }

const featured = ['getting-started', 'scorekeeping', 'clock-control', 'game-day']

export default async function HelpPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams
  const query = typeof q === 'string' ? q.slice(0, 100) : ''
  const groups = (Object.keys(categoryTitles) as HelpCategory[])
    .map((category) => ({ category, articles: helpArticles.filter((article) => article.category === category) }))
    .filter((group) => group.articles.length)

  return (
    <main className="mx-auto grid w-full max-w-6xl gap-12 px-4 py-10 sm:px-8 sm:py-14">
      <div className="grid gap-6">
        <div className="grid max-w-2xl gap-3">
          <p className="text-sm font-medium text-[#A64320] dark:text-[#FFAE88]">Help Center</p>
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">How can we help?</h1>
          <p className="text-pretty text-muted-foreground">Guides for organizers and game officials, from the first setup to the final buzzer.</p>
        </div>
        <HelpSearch initialQuery={query} />
      </div>

      <section aria-labelledby="start-here" className="grid gap-4">
        <h2 id="start-here" className="text-lg font-semibold">Start here</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {featured.flatMap((slug) => helpArticles.filter((article) => article.slug === slug)).map((article) => (
            <li key={article.slug}>
              <Link href={'/help/' + article.slug} className="group grid h-full content-start gap-2 rounded-xl border bg-card p-5 outline-none transition-colors hover:border-foreground/20 hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring">
                <span className="flex items-center justify-between gap-2 font-semibold">
                  {article.title}
                  <ArrowRightIcon aria-hidden="true" className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </span>
                <span className="text-sm text-pretty text-muted-foreground">{article.summary}</span>
                <AudienceList audience={article.audience} />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="all-guides" className="grid gap-6">
        <h2 id="all-guides" className="text-lg font-semibold">All guides</h2>
        <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map(({ category, articles }) => (
            <section key={category} aria-labelledby={'category-' + category} className="grid content-start gap-2">
              <h3 id={'category-' + category} className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">{categoryTitles[category]}</h3>
              <ul className="grid gap-1">
                {articles.map((article) => (
                  <li key={article.slug}>
                    <Link href={'/help/' + article.slug} className="font-medium underline-offset-4 hover:underline">{article.title}</Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </section>

      <section aria-labelledby="contact-support" className="grid gap-3 rounded-xl border bg-muted/30 p-5 sm:p-6">
        <h2 id="contact-support" className="text-lg font-semibold">Still need help?</h2>
        <SupportDetails urgent />
        <p className="text-sm text-muted-foreground">
          Not urgent? <Link href="/feedback?from=/help" className="font-medium text-foreground underline underline-offset-4">Send feedback</Link> and follow our reply in Shotclock.
        </p>
      </section>
    </main>
  )
}
