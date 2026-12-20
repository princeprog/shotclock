'use client'

import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { SearchIcon } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { searchHelp } from '@/lib/help'
import { helpArticles } from '@/lib/help-articles'

export function HelpSearch({ initialQuery }: { initialQuery: string }) {
  const [query, setQuery] = useState(initialQuery)
  const deferred = useDeferredValue(query).trim()
  const results = useMemo(() => searchHelp(helpArticles, deferred).slice(0, 8), [deferred])

  // Keep the search in the address so Back and refresh return to the same results.
  useEffect(() => {
    const url = new URL(window.location.href)
    if (deferred) url.searchParams.set('q', deferred)
    else url.searchParams.delete('q')
    window.history.replaceState(window.history.state, '', url)
  }, [deferred])

  return (
    <form role="search" className="grid max-w-2xl gap-4" onSubmit={(event) => event.preventDefault()}>
      <label htmlFor="help-search" className="sr-only">Search the Help Center</label>
      <div className="relative">
        <SearchIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          id="help-search"
          type="search"
          value={query}
          maxLength={100}
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Search, for example “timeout” or “import roster”"
          className="h-12 pl-11 text-base md:text-base"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <p role="status" className="sr-only">{deferred ? `${results.length} ${results.length === 1 ? 'guide' : 'guides'} found` : ''}</p>
      {deferred && (results.length ? (
        <ul className="divide-y rounded-xl border" aria-label="Search results">
          {results.map(({ article, section }) => (
            <li key={article.slug}>
              <Link href={'/help/' + article.slug + (section ? '#' + section.id : '')} className="grid gap-1 px-4 py-3 outline-none hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">
                <span className="font-medium">{article.title}{section && <span className="font-normal text-muted-foreground"> · {section.title}</span>}</span>
                <span className="text-sm text-pretty text-muted-foreground">{article.summary}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed px-4 py-6 text-sm text-muted-foreground">
          No guides match “{deferred}”. Try fewer or different words, or contact support below.
        </p>
      ))}
    </form>
  )
}
