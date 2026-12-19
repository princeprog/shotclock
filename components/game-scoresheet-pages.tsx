import type { ScoreSheet, SheetPlayer, StatLine } from '@/lib/phase6'
import { blankLines, runningColumns, scoresheetPages, winningSide } from '@/lib/game-scoresheet'
import { formatGameDateTime } from '@/lib/league-time'
import { periodLabel } from '@/lib/live-scoring'
import styles from './game-scoresheet.module.css'

type Side = 'home' | 'away'
type Page = ReturnType<typeof scoresheetPages>[number]
const sides = ['home', 'away'] as const
const sideNames = { home: 'Home', away: 'Away' }
const stats = [
  ['points', 'PTS'], ['rebounds', 'REB'], ['assists', 'AST'], ['steals', 'STL'],
  ['blocks', 'BLK'], ['turnovers', 'TO'], ['fouls', 'PF'],
] as const satisfies ReadonlyArray<readonly [keyof StatLine, string]>

export function ScoresheetPages({ game, continuation }: { game: ScoreSheet; continuation: boolean }) {
  const pages = scoresheetPages(game, continuation)
  const stage = game.stage.replaceAll('_', ' ')
  const long = [game.league, game.season, game.division, game.venue, game.home.name, game.away.name, game.bestPlayer].some(value => (value?.length ?? 0) > 40)
  return <>
    {pages.map((page, i) => (
      <article key={i} className={styles.page} data-compact={long || undefined}>
        <header className={styles.header}>
          <div className={styles.masthead}>
            <strong>Shotclock</strong>
            <h1>{page.kind === 'result' ? 'Final game report' : page.kind === 'roster' ? 'Team rosters' : 'Running score'}
              {(page.kind === 'running' ? page.extra : i > 0) && ' · Continued'}</h1>
            <span>{game.audience === 'internal' ? 'Internal use only' : 'Shareable'}</span>
          </div>
          <p><b>{game.league}</b> · {game.season} · {game.division} · <span className={styles.stage}>{stage}</span></p>
          <p>{formatGameDateTime(game.scheduledAt, game.timeZone)} ({game.timeZone}) · {game.venue || 'Venue to be confirmed'}</p>
        </header>
        {page.kind === 'roster' && <>
          <p className={styles.hint}>Mark each player’s first entry under In. Record foul types in order and enter the period and time for each timeout.</p>
          {sides.map(side => <Roster key={side} side={side} team={game[side].name} players={page[side]} />)}
        </>}
        {page.kind === 'running' && <RunningScore page={page} game={game} />}
        {page.kind === 'result' && <FinalResult page={page} game={game} first={i === 0} last={i === pages.length - 1} />}
        <footer className={styles.footer}>
          <span>Generated {formatGameDateTime(game.generatedAt, game.timeZone)} ({game.timeZone})</span>
          <b>Page {i + 1} of {pages.length}</b>
        </footer>
      </article>
    ))}
  </>
}

function TimeoutLog({ label }: { label: string }) {
  return <div className={styles.timeouts}>
    <b>{label}</b>
    {Array.from({ length: 8 }, (_, i) => <span key={i} />)}
  </div>
}

function Roster({ side, team, players }: { side: Side; team: string; players: SheetPlayer[] }) {
  const rows = [...players, ...Array<undefined>(blankLines(players)).fill(undefined)]
  return <section className={styles.roster}>
    <h2><span>{sideNames[side]}</span> {team}</h2>
    <table aria-label={sideNames[side] + ' roster'}>
      <thead>
        <tr>
          <th scope="col" className={styles.jersey}>No.</th>
          <th scope="col" className={styles.player}>Player</th>
          <th scope="col" className={styles.jersey}>In</th>
          {[1, 2, 3, 4, 5].map(n => <th scope="col" className={styles.foul} key={n}>F{n}</th>)}
          <th scope="col">Scoring tally</th>
          <th scope="col" className={styles.total}>Pts</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((player, i) => <tr key={i}>
          <td>{player?.jersey}</td><th scope="row" className={styles.player}>{player?.name}</th>
          <td /><td /><td /><td /><td /><td /><td /><td />
        </tr>)}
      </tbody>
    </table>
    <TimeoutLog label="Timeouts" />
  </section>
}

function Periods({ game, periods, scores }: { game: ScoreSheet; periods: number[]; scores?: ScoreSheet['periodScores'] }) {
  return <table className={styles.periods} aria-label="Points by period">
    <thead><tr>
      <th scope="col">Points</th>
      {periods.map(p => <th key={p} scope="col">{periodLabel(p, game.periodCount)}</th>)}
      <th scope="col">Final</th>
    </tr></thead>
    <tbody>
      {sides.map(side => <tr key={side}>
        <th scope="row">{sideNames[side]}</th>
        {periods.map((p, index) => <td key={p}>{scores?.[index][side]}</td>)}
        <td>{scores && game[side].score}</td>
      </tr>)}
    </tbody>
  </table>
}

function TeamFouls({ game }: { game: ScoreSheet }) {
  return <>
    <p className={styles.hint}><b>Team fouls</b> · Mark through foul {game.bonusFouls} for the bonus. Continue {periodLabel(game.periodCount, game.periodCount)} fouls in overtime.</p>
    <div className={styles.fouls}>
      {Array.from({ length: game.periodCount }, (_, i) => (
        <div key={i}>
          <b>{periodLabel(i + 1, game.periodCount)}</b>
          {sides.map(side => <div key={side}>
            <b>{side === 'home' ? 'H' : 'A'}</b>
            {Array.from({ length: game.bonusFouls }, (_, f) => <span key={f}>{f + 1}</span>)}
          </div>)}
        </div>
      ))}
    </div>
  </>
}

function RunningScore({ game, page }: { game: ScoreSheet; page: Extract<Page, { kind: 'running' }> }) {
  return <>
    <div className={styles.teams}>
      {sides.map(side => <h2 key={side}><span>{sideNames[side]}</span> {game[side].name}</h2>)}
    </div>
    <p className={styles.hint}>Enter the scorer’s number beside the new total under H (home) or A (away). Circle each period’s last total.</p>
    <div className={styles.running}>
      {runningColumns(page.extra).map(column => (
        <table key={column[0]} aria-label={`Running points ${column[0]} to ${column.at(-1)}`}>
          <thead><tr><th scope="col">H</th><th scope="col">Pts</th><th scope="col">A</th></tr></thead>
          <tbody>{column.map(n => <tr key={n}><td /><th scope="row">{n}</th><td /></tr>)}</tbody>
        </table>
      ))}
    </div>
    {page.extra ? <>
      <TimeoutLog label="Home timeouts" />
      <TimeoutLog label="Away timeouts" />
    </> : <TeamFouls game={game} />}
    <p className={styles.hint}><b>Period totals</b> · {game.periodCount} × {game.periodMinutes} min · Overtime {game.overtimeMinutes} min</p>
    <Periods game={game} periods={page.periods} />
    <div className={styles.winner}>Winner</div>
    <Signatures />
  </>
}

function Signatures() {
  return <div className={styles.signatures}>
    <span>Referee signature</span><span>Scorer signature</span><span>Timekeeper signature</span>
  </div>
}

function FinalResult({ game, page, first, last }: {
  game: ScoreSheet; page: Extract<Page, { kind: 'result' }>; first: boolean; last: boolean
}) {
  const winner = winningSide(game)
  const box = game.liveScored && !game.forfeit
  return <>
    <div className={styles.result}>
      {sides.map(side => <div key={side}>
        <span>{sideNames[side]}{side === winner && ' · Winner'}</span>
        <h2>{game[side].name}</h2>
        <strong>{game[side].score ?? '—'}</strong>
      </div>)}
    </div>
    {!box ? <p className={styles.note}>{game.forfeit
      ? `${game[game.forfeit].name} forfeited this game.`
      : 'The final score was entered manually. No box score was recorded.'}</p> : <>
      {page.periods.length > 0 && <Periods game={game} periods={page.periods.map(p => p.period)} scores={page.periods} />}
      {first && game.bestPlayer && <p className={styles.note}><b>Best player</b> · {game.bestPlayer}</p>}
      {sides.map(side => page[side].length > 0 && <BoxScore key={side} side={side} players={page[side]} all={game[side].players} />)}
      <p className={styles.hint}>Player rows may be omitted for privacy. Team scores include all recorded points.</p>
    </>}
    {last && <Signatures />}
  </>
}

function BoxScore({ side, players, all }: { side: Side; players: SheetPlayer[]; all: SheetPlayer[] }) {
  // Sum only the records permitted by the server. Never infer withheld player stats
  // from the official score. Print totals once, after the team's last player.
  const listed = players.at(-1) === all.at(-1)
    ? all.flatMap(player => player.participation === 'played' && player.stats ? [player.stats] : [])
    : []
  return <table className={styles.box} aria-label={sideNames[side] + ' player statistics'}>
    <thead><tr>
      <th scope="col" className={styles.jersey}>No.</th>
      <th scope="col" className={styles.player}>{sideNames[side]} players</th>
      {stats.map(([key, label]) => <th scope="col" key={key}>{label}</th>)}
    </tr></thead>
    <tbody>
      {players.map((player, i) => <tr key={i}>
        <td>{player.jersey ?? '—'}</td><th scope="row" className={styles.player}>{player.name}</th>
        {player.stats && player.participation === 'played'
          ? stats.map(([key]) => <td key={key}>{player.stats?.[key]}</td>)
          : <td colSpan={stats.length}>{player.participation === 'dnp' ? 'Did not play' : 'No stats recorded'}</td>}
      </tr>)}
    </tbody>
    {listed.length > 0 && <tfoot><tr>
      <th scope="row" colSpan={2}>Listed players total</th>
      {stats.map(([key]) => <td key={key}>{listed.reduce((sum, row) => sum + row[key], 0)}</td>)}
    </tr></tfoot>}
  </table>
}
