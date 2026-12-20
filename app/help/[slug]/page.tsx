import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AudienceList, HelpSections } from '@/components/help-content'
import { SupportDetails } from '@/components/support-contact'
import { Button } from '@/components/ui/button'
import { categoryTitles } from '@/lib/help'
import { helpArticles } from '@/lib/help-articles'

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const article = helpArticles.find((item) => item.slug === slug)
  return { title: (article?.title ?? 'Help Center') + ' · Shotclock Help' }
}

export default async function HelpArticlePage({ params }: Props) {
  const { slug } = await params
  const article = helpArticles.find((item) => item.slug === slug)
  if (!article) notFound()
  const related = helpArticles.filter((item) => item.category === article.category && item.slug !== article.slug)

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8 sm:py-12">
      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li><Link href="/help" className="underline-offset-4 hover:text-foreground hover:underline">Help Center</Link></li>
          <li aria-hidden="true">/</li>
          <li>{categoryTitles[article.category]}</li>
        </ol>
      </nav>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-x-16">
        <header className="grid max-w-3xl gap-3 lg:col-start-1">
          <h1 className="text-3xl font-semibold tracking-tight text-balance">{article.title}</h1>
          <p className="text-lg text-pretty text-muted-foreground">{article.summary}</p>
          <AudienceList audience={article.audience} />
        </header>
        {article.sections.length > 2 && (
          <nav aria-labelledby="on-this-page" className="self-start rounded-xl border p-4 text-sm lg:sticky lg:top-8 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:border-0 lg:p-0">
            <h2 id="on-this-page" className="mb-2 font-semibold">On this page</h2>
            <ol className="grid gap-1.5">
              {article.sections.map((section) => (
                <li key={section.id}>
                  <a href={'#' + section.id} className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">{section.title}</a>
                </li>
              ))}
            </ol>
          </nav>
        )}
        <div className="grid min-w-0 max-w-3xl gap-10 lg:col-start-1">
          <HelpSections sections={article.sections} />
          {article.actions && (
            <div className="flex flex-wrap gap-2 border-t pt-6">
              {article.actions.map((action) => (
                <Button key={action.href} variant="outline" nativeButton={false} render={<Link href={action.href} />}>{action.label}</Button>
              ))}
            </div>
          )}
          <div className="grid gap-6 rounded-xl border bg-muted/30 p-5 sm:grid-cols-2 sm:p-6">
            <section aria-labelledby="more-help" className="grid content-start gap-3">
              <h2 id="more-help" className="font-semibold">Still need help?</h2>
              <SupportDetails subject={'Shotclock help: ' + article.title} urgent={article.category === 'gameday'} />
              <Link href={'/feedback?from=/help/' + article.slug} className="w-fit text-sm font-medium underline underline-offset-4">Send feedback about this guide</Link>
            </section>
            {related.length > 0 && (
              <section aria-labelledby="related" className="grid content-start gap-3">
                <h2 id="related" className="font-semibold">Related guides</h2>
                <ul className="grid gap-1.5 text-sm">
                  {related.map((item) => (
                    <li key={item.slug}><Link href={'/help/' + item.slug} className="font-medium underline-offset-4 hover:underline">{item.title}</Link></li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </div>
    </main>
  )
}
