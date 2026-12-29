// Help Center content model, search and contextual links. Kept free of React so tests can run it directly.
export type HelpBlock =
  | { type: 'p' | 'tip' | 'warning'; text: string }
  | { type: 'steps' | 'list'; items: string[] }
  | { type: 'keys'; items: [keys: string, action: string][] }
  | { type: 'faq'; items: [question: string, answer: string][] }

export type HelpSection = { id: string; title: string; blocks: HelpBlock[] }
export type Audience = 'organizer' | 'scorekeeper' | 'timekeeper'
export type HelpCategory = 'start' | 'league' | 'games' | 'gameday' | 'privacy' | 'support'
export type HelpArticle = {
  slug: string
  title: string
  summary: string
  category: HelpCategory
  audience: Audience[]
  keywords: string[]
  sections: HelpSection[]
  actions?: { href: string; label: string }[]
}

export const categoryTitles: Record<HelpCategory, string> = {
  start: 'Getting started',
  league: 'Set up your league',
  games: 'Schedules and results',
  gameday: 'Game day',
  privacy: 'Players and privacy',
  support: 'Help and support',
}

export const audienceTitles: Record<Audience, string> = {
  organizer: 'Organizers',
  scorekeeper: 'Scorekeepers and statisticians',
  timekeeper: 'Timekeepers',
}

// Text marked **like this** names an on-screen label and is shown in bold.
export function inlineParts(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((part) =>
    part.startsWith('**') && part.endsWith('**') ? { text: part.slice(2, -2), strong: true } : { text: part, strong: false },
  )
}

const plain = (text: string) => text.replace(/\*\*/g, '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')

export function blockText(block: HelpBlock): string {
  if ('text' in block) return block.text
  return block.items.map((item) => (Array.isArray(item) ? item.join(' ') : item)).join(' ')
}

export type HelpMatch = { article: HelpArticle; section?: HelpSection; score: number }

// Every term must appear somewhere in an article. Titles and keywords weigh more than body text, and the
// section matching the most terms becomes the link target.
export function searchHelp(articles: HelpArticle[], query: string): HelpMatch[] {
  const terms = plain(query).split(/[^a-z0-9+]+/).filter((term) => term.length > 1)
  if (!terms.length) return []
  const matches: HelpMatch[] = []
  for (const article of articles) {
    const title = plain(article.title)
    const keywords = plain(article.keywords.join(' '))
    const summary = plain(article.summary)
    const sections = article.sections.map((section) => ({
      section,
      title: plain(section.title),
      body: plain(section.blocks.map(blockText).join(' ')),
    }))
    let score = 0
    for (const term of terms) {
      let found = 0
      if (title.includes(term)) found += 6
      if (keywords.includes(term)) found += 4
      if (summary.includes(term)) found += 2
      for (const part of sections) found += (part.title.includes(term) ? 3 : 0) + (part.body.includes(term) ? 1 : 0)
      if (!found) {
        score = 0
        break
      }
      score += found
    }
    if (!score) continue
    let best: { section: HelpSection; hits: number } | undefined
    for (const part of sections) {
      const hits = terms.reduce((total, term) => total + (part.title.includes(term) ? 2 : 0) + (part.body.includes(term) ? 1 : 0), 0)
      if (hits && (!best || hits > best.hits)) best = { section: part.section, hits }
    }
    matches.push({ article, section: best?.section, score })
  }
  return matches.sort((a, b) => b.score - a.score || a.article.title.localeCompare(b.article.title))
}

const pageHelp: [RegExp, string, string?][] = [
  [/^\/setup$/, 'getting-started', 'guided-setup'],
  [/^\/$/, 'getting-started'],
  [/^\/manage\/(leagues|seasons)$/, 'leagues-and-seasons'],
  [/^\/manage\/divisions$/, 'leagues-and-seasons', 'divisions'],
  [/^\/manage\/teams$/, 'teams-and-rosters'],
  [/^\/manage\/rosters\/[^/]+$/, 'teams-and-rosters', 'players'],
  [/^\/manage\/venues$/, 'venues-and-schedules', 'venues'],
  [/^\/manage\/games\/generate$/, 'venues-and-schedules', 'generate'],
  [/^\/manage\/games$/, 'venues-and-schedules'],
  [/^\/manage\/officials$/, 'officials-and-staff', 'invite-officials'],
  [/^\/manage\/staff$/, 'officials-and-staff', 'staff'],
  [/^\/manage\/activity$/, 'officials-and-staff', 'activity'],
  [/^\/manage\/standings$/, 'results-and-reports', 'standings'],
  [/^\/manage\/player-stats$/, 'results-and-reports', 'exports'],
  [/^\/manage\/consent$/, 'website-and-privacy', 'consent'],
  [/^\/account$/, 'faq', 'access'],
  [/^\/scorekeeping$/, 'scorekeeping', 'before'],
  [/^\/scorekeeping\/games\/[^/]+\/clock$/, 'clock-control'],
  [/^\/scorekeeping\/games\/[^/]+$/, 'scorekeeping'],
]

export function helpForPath(pathname: string): { slug: string; section?: string } | null {
  const match = pageHelp.find(([pattern]) => pattern.test(pathname))
  return match ? { slug: match[1], ...(match[2] ? { section: match[2] } : {}) } : null
}

export function helpHref({ slug, section }: { slug: string; section?: string }) {
  return '/help/' + slug + (section ? '#' + section : '')
}

export type ConsoleGuide = 'scorekeeping' | 'clock-control'

// Console quick help reuses sections of the full guides, so the console and the Help Center never disagree.
export const consoleHelp: Record<ConsoleGuide, [slug: string, section: string][]> = {
  scorekeeping: [['scorekeeping', 'quick'], ['scorekeeping', 'substitutions'], ['scorekeeping', 'timeouts'], ['scorekeeping', 'periods'], ['game-day', 'status'], ['scorekeeping', 'offline'], ['scorekeeping', 'devices']],
  'clock-control': [['clock-control', 'quick'], ['clock-control', 'clocks'], ['clock-control', 'timeouts'], ['clock-control', 'horns'], ['clock-control', 'control'], ['game-day', 'clock']],
}

export function consoleHelpSections(articles: HelpArticle[], guide: ConsoleGuide): HelpSection[] {
  return consoleHelp[guide].flatMap(([slug, id]) => articles.find((article) => article.slug === slug)?.sections.filter((section) => section.id === id) ?? [])
}
