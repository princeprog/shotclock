import { Fragment } from 'react'
import { LightbulbIcon, TriangleAlertIcon } from 'lucide-react'
import { Kbd, KbdGroup } from '@/components/ui/kbd'
import { audienceTitles, inlineParts, type Audience, type HelpBlock, type HelpSection } from '@/lib/help'

export function AudienceList({ audience }: { audience: Audience[] }) {
  return (
    <ul aria-label="Written for" className="flex flex-wrap gap-1.5 text-xs text-muted-foreground">
      {audience.map((item) => <li key={item} className="rounded-full border px-2 py-0.5">{audienceTitles[item]}</li>)}
    </ul>
  )
}

export function HelpText({ text }: { text: string }) {
  return inlineParts(text).map((part, index) =>
    part.strong ? <strong key={index} className="font-semibold text-foreground">{part.text}</strong> : <Fragment key={index}>{part.text}</Fragment>,
  )
}

function Block({ block }: { block: HelpBlock }) {
  switch (block.type) {
    case 'p':
      return <p className="text-pretty"><HelpText text={block.text} /></p>
    case 'tip':
    case 'warning': {
      const Icon = block.type === 'tip' ? LightbulbIcon : TriangleAlertIcon
      return (
        <p className={'flex gap-3 rounded-lg border p-3 text-pretty ' + (block.type === 'tip' ? 'bg-muted/40' : 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100')}>
          <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span><span className="sr-only">{block.type === 'tip' ? 'Tip: ' : 'Important: '}</span><HelpText text={block.text} /></span>
        </p>
      )
    }
    case 'steps':
      return <ol className="grid list-decimal gap-2 pl-5 marker:font-medium marker:text-muted-foreground">{block.items.map((item) => <li key={item} className="pl-1 text-pretty"><HelpText text={item} /></li>)}</ol>
    case 'list':
      return <ul className="grid list-disc gap-2 pl-5 marker:text-muted-foreground">{block.items.map((item) => <li key={item} className="pl-1 text-pretty"><HelpText text={item} /></li>)}</ul>
    case 'keys':
      return (
        <dl className="grid grid-cols-[minmax(4.5rem,auto)_1fr] gap-x-4 gap-y-2 rounded-lg border p-3">
          {block.items.map(([keys, action]) => (
            <Fragment key={keys}>
              <dt><KbdGroup>{keys.split(' ').map((key) => <Kbd key={key} className="text-foreground">{key}</Kbd>)}</KbdGroup></dt>
              <dd>{action}</dd>
            </Fragment>
          ))}
        </dl>
      )
    case 'faq':
      return (
        <dl className="grid gap-4">
          {block.items.map(([question, answer]) => (
            <div key={question} className="grid gap-1">
              <dt className="font-medium text-foreground">{question}</dt>
              <dd className="text-pretty"><HelpText text={answer} /></dd>
            </div>
          ))}
        </dl>
      )
  }
}

export function HelpBlocks({ blocks }: { blocks: HelpBlock[] }) {
  return <div className="grid gap-4 text-[15px] leading-relaxed text-muted-foreground">{blocks.map((block, index) => <Block key={index} block={block} />)}</div>
}

export function HelpSections({ sections, level = 2 }: { sections: HelpSection[]; level?: 2 | 3 }) {
  const Heading = level === 2 ? 'h2' : 'h3'
  return sections.map((section) => (
    <section key={section.id} aria-labelledby={'help-' + section.id} className="grid scroll-mt-8 gap-3" id={section.id}>
      <Heading id={'help-' + section.id} className={level === 2 ? 'text-xl font-semibold tracking-tight' : 'text-base font-semibold'}>{section.title}</Heading>
      <HelpBlocks blocks={section.blocks} />
    </section>
  ))
}
