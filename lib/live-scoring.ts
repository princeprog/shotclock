// Shapes returned by the live scoring API and the device-side queue of changes waiting to be sent.
export type PlayKind = 'points' | 'rebound' | 'assist' | 'steal' | 'block' | 'turnover' | 'foul' | 'timeout'
export type Participation = 'played' | 'dnp' | 'unmarked'
export type PlayCorrectionValue = { kind: PlayKind; points: number | null; seasonTeamId: string | null; rosterId: string | null; period: number; clockMs: number | null }
export type PlayCorrection = { id: string; revision: number; before: PlayCorrectionValue; after: PlayCorrectionValue; reason: string | null; by: string; at: string }
export type LivePlayer = { participation?: Participation; rosterId: string; name: string; jersey: number | null; points: number; rebounds: number; assists: number; steals: number; blocks: number; turnovers: number; fouls: number }
export type LiveTeam = { seasonTeamId: string | null; name: string; score: number; teamFouls: number; timeouts: number; inBonus: boolean; players: LivePlayer[] }
export type LivePlay = { revision?: number; corrections?: PlayCorrection[]; id: string; sequence: number; kind: PlayKind | 'period_end'; points: number | null; seasonTeamId: string | null; rosterId: string | null; player: string | null; period: number; clockMs: number | null; voided: boolean; pending?: boolean }
export type LiveClock = { remainingMs: number; running: boolean; serverTime: string }
export type ShotClock = LiveClock & { fullSeconds: number; shortSeconds: number; visible: boolean }
// Who runs the clocks: the scorer alone, or a separate clock operator. Only scorekeepers receive this.
export type LiveTable = { mode: 'solo' | 'split'; clockEpoch: number; scorerConnected: boolean; clockOperator: { deviceId: string; name: string | null; connected: boolean } | null }
export type LiveState = {
  // Browser-only measurements; never sent back to the API or persisted with plays.
  timing?: { receivedAt: number; roundTripMs: number }
  gameId: string
  status: 'scheduled' | 'live' | 'completed'
  version: number
  stage: 'preliminary' | 'quarterfinal' | 'semifinal' | 'final' | 'third_place'
  scheduledAt: string | null
  leagueName: string
  seasonName: string
  divisionName: string
  venueName: string | null
  timeZone: string | null
  seasonStatus: 'draft' | 'active' | 'completed'
  format: { periodCount: number; periodMinutes: number; overtimeMinutes: number; bonusFouls: number }
  period: number
  clock: LiveClock | null
  shotClock?: ShotClock | null
  table?: LiveTable | null
  home: LiveTeam
  away: LiveTeam
  periodScores: { period: number; home: number; away: number }[]
  finalScore: { home: number; away: number } | null
  bestPlayer: (LivePlayer & { seasonTeamId: string | null; teamName: string }) | null
  plays: LivePlay[]
  scorer: { deviceId: string; name: string | null } | null
  live: boolean
}
export type PendingPlay = { id: string; kind: PlayKind; points?: number; seasonTeamId: string; rosterId?: string; period: number; clockMs: number; recordedAt: string }
// Clock changes carry the clock epoch they were made under, so the API rejects them once clock control has moved.
export type ClockItem = { type: 'clock'; running: boolean; remainingMs: number; at: string; epoch?: number } | { type: 'shot-clock'; commandId: string; running: boolean; remainingMs: number; visible: boolean; at: string; epoch?: number }
export type OutboxItem = { type: 'play'; play: PendingPlay } | { type: 'void'; eventId: string; previous?: LivePlay; sourceVersion?: number } | { type: 'participation'; rosterId: string; status: Participation } | { type: 'correct'; eventId: string; commandId: string; expectedRevision: number; previous: LivePlay; sourceVersion?: number; event: PendingPlay; reason?: string } | ClockItem
export type OutboxRole = 'scorer' | 'clock'
export const isClockItem = (item: OutboxItem): item is ClockItem => item.type === 'clock' || item.type === 'shot-clock'

// Matches the API's conflict message when another device has taken over the game.
export const SCORER_MOVED = 'This game is being scored on another device.'
// A player's fifth personal foul disqualifies them: no more plays can be recorded for them unless a foul is undone.
export const FOUL_LIMIT = 5
export const fouledOut = (player: Pick<LivePlayer, 'fouls'>) => player.fouls >= FOUL_LIMIT
const statKey = { points: 'points', rebound: 'rebounds', assist: 'assists', steal: 'steals', block: 'blocks', turnover: 'turnovers', foul: 'fouls' } as const

type QueueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
function browserStorage(): QueueStorage | undefined {
  if (typeof window === 'undefined') return undefined
  try { return window.localStorage } catch { return undefined }
}

// One ID per browser, so the API knows which device holds a game.
export function deviceId(storage = browserStorage(), create = () => crypto.randomUUID()) {
  try {
    const saved = storage?.getItem('shotclock:device-id')
    if (saved && /^[0-9a-f-]{36}$/i.test(saved)) return saved
    const id = create()
    storage?.setItem('shotclock:device-id', id)
    return id
  } catch { return create() }
}

// Changes wait here, in order, until the API confirms them, so scoring continues while the gym's internet is down.
// The scorer and the clock operator keep separate queues, so both roles can run in one browser without mixing.
const outboxKey = (gameId: string, role: OutboxRole) => `shotclock:${role === 'clock' ? 'clock' : 'live'}-outbox:${gameId}`
export function readOutbox(gameId: string, role: OutboxRole = 'scorer', storage = browserStorage()): OutboxItem[] {
  try {
    const value: unknown = JSON.parse(storage?.getItem(outboxKey(gameId, role)) ?? '[]')
    return Array.isArray(value) ? value as OutboxItem[] : []
  } catch { return [] }
}

export function saveOutbox(gameId: string, items: OutboxItem[], role: OutboxRole = 'scorer', storage = browserStorage()) {
  try {
    if (items.length) storage?.setItem(outboxKey(gameId, role), JSON.stringify(items))
    else storage?.removeItem(outboxKey(gameId, role))
  } catch { /* The queue stays in memory for this session. */ }
}

// The next request to send: consecutive plays go together (at most 100); an undo or clock change goes alone.
export function nextBatch(outbox: OutboxItem[]) {
  const first = outbox[0]
  if (!first) return null
  if (first.type !== 'play') return { items: [first] }
  const end = outbox.findIndex((item) => item.type !== 'play')
  return { items: outbox.slice(0, Math.min(end === -1 ? outbox.length : end, 100)) }
}

function addPlay(team: LiveTeam, play: PendingPlay, period: number, sign: 1 | -1): LiveTeam {
  const points = play.kind === 'points' ? (play.points ?? 0) * sign : 0
  return {
    ...team,
    score: team.score + points,
    teamFouls: team.teamFouls + (play.kind === 'foul' && play.period === period ? sign : 0),
    timeouts: team.timeouts + (play.kind === 'timeout' ? sign : 0),
    players: team.players.map((player) => {
      if (player.rosterId !== play.rosterId || play.kind === 'timeout') return player
      const key = statKey[play.kind]
      return { ...player, ...(sign === 1 ? { participation: 'played' as const } : {}), [key]: player[key] + (play.kind === 'points' ? points : sign) }
    }),
  }
}

// Shows queued plays, undos and clock changes on top of the last state the API sent.
export function withPending(state: LiveState, outbox: OutboxItem[]): LiveState {
  let home = state.home
  let away = state.away
  let plays = state.plays
  let clock = state.clock
  let shotClock = state.shotClock
  let periodScores = state.periodScores
  // A queued basket, or its undo, shows in that period's line score straight away.
  const addPeriodPoints = (play: PendingPlay, sign: 1 | -1) => {
    if (play.kind !== 'points' || !play.points) return
    const points = play.points * sign
    const forHome = play.seasonTeamId === state.home.seasonTeamId
    periodScores = periodScores.map((line) => line.period !== play.period ? line : forHome ? { ...line, home: line.home + points } : { ...line, away: line.away + points })
  }
  const playerName = (rosterId?: string) => [...state.home.players, ...state.away.players].find((player) => player.rosterId === rosterId)?.name ?? null
  for (const item of outbox) {
    if (item.type === 'clock') {
      clock = { remainingMs: item.remainingMs, running: item.running, serverTime: item.at }
      if (!item.running && shotClock?.running) shotClock = { ...shotClock, remainingMs: clockRemaining(shotClock, Date.parse(shotClock.serverTime), Date.parse(item.at)), running: false, serverTime: item.at }
      continue
    }
    if (item.type === 'shot-clock') {
      if (shotClock) shotClock = { ...shotClock, remainingMs: item.remainingMs, running: item.running, visible: item.visible, serverTime: item.at }
      continue
    }
    if (item.type === 'participation') {
      const update = (team: LiveTeam) => ({ ...team, players: team.players.map((player) => player.rosterId === item.rosterId ? { ...player, participation: item.status } : player) })
      home = update(home)
      away = update(away)
      continue
    }
    if (item.type === 'play') {
      if (plays.some((play) => play.id === item.play.id)) continue
      if (item.play.seasonTeamId === home.seasonTeamId) home = addPlay(home, item.play, state.period, 1)
      else away = addPlay(away, item.play, state.period, 1)
      addPeriodPoints(item.play, 1)
      plays = [{ id: item.play.id, sequence: 0, kind: item.play.kind, points: item.play.points ?? null, seasonTeamId: item.play.seasonTeamId, rosterId: item.play.rosterId ?? null, player: playerName(item.play.rosterId), period: item.play.period, clockMs: item.play.clockMs, voided: false, pending: true }, ...plays]
      continue
    }
    // Older history entries are optimistic only against their original snapshot.
    // A newer snapshot may already include the correction outside its 30-play window.
    const target = plays.find((play) => play.id === item.eventId) ?? (item.sourceVersion === state.version ? item.previous : undefined)
    if (!target || target.voided || target.kind === 'period_end' || !target.seasonTeamId) continue
    if (item.type === 'correct' && (target.revision ?? 0) !== item.expectedRevision) continue
    const reversed: PendingPlay = { id: target.id, kind: target.kind, points: target.points ?? undefined, seasonTeamId: target.seasonTeamId, rosterId: target.rosterId ?? undefined, period: target.period, clockMs: target.clockMs ?? 0, recordedAt: '' }
    if (target.seasonTeamId === home.seasonTeamId) home = addPlay(home, reversed, state.period, -1)
    else away = addPlay(away, reversed, state.period, -1)
    addPeriodPoints(reversed, -1)
    if (item.type === 'correct') {
      if (item.event.seasonTeamId === home.seasonTeamId) home = addPlay(home, item.event, state.period, 1)
      else away = addPlay(away, item.event, state.period, 1)
      addPeriodPoints(item.event, 1)
      const corrected: LivePlay = { ...target, ...item.event, points: item.event.points ?? null, rosterId: item.event.rosterId ?? null,
        player: playerName(item.event.rosterId), revision: item.expectedRevision + 1, pending: true }
      plays = plays.some((play) => play.id === item.eventId) ? plays.map((play) => play.id === item.eventId ? corrected : play) : [corrected, ...plays]
    } else {
      const undone = { ...target, voided: true, pending: true }
      plays = plays.some((play) => play.id === item.eventId) ? plays.map((play) => play.id === item.eventId ? undone : play) : [undone, ...plays]
    }
  }
  const bonus = state.format.bonusFouls
  return { ...state, clock, shotClock, plays, periodScores, home: { ...home, inBonus: away.teamFouls >= bonus }, away: { ...away, inBonus: home.teamFouls >= bonus } }
}

// Time left on the clock now. A running clock counts down from the moment its reading was taken.
export function clockRemaining(clock: LiveClock | null, readAt: number, now: number) {
  if (!clock) return 0
  return clock.running ? Math.max(0, clock.remainingMs - Math.max(0, now - readAt)) : clock.remainingMs
}

// Map server timestamps to the local clock at the time the snapshot arrived.
export function clockServerOffset(clock: LiveClock | null, receivedAt: number) {
  return clock ? Date.parse(clock.serverTime) - receivedAt : 0
}

export function clockServerTimestamp(offset: number) {
  return new Date(Date.now() + offset).toISOString()
}

// Minutes and seconds, with tenths in the last minute like a game clock.
export function formatClock(ms: number) {
  if (ms < 60_000) return `${Math.floor(ms / 1000)}.${Math.floor((ms % 1000) / 100)}`
  const seconds = Math.ceil(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function periodLabel(period: number, periodCount: number) {
  if (period > periodCount) return `OT${period - periodCount > 1 ? period - periodCount : ''}`
  return `${periodCount === 4 ? 'Q' : periodCount === 2 ? 'H' : 'P'}${period}`
}

const playCopy: Record<PlayKind | 'period_end', string> = { points: 'points', rebound: 'Rebound', assist: 'Assist', steal: 'Steal', block: 'Block', turnover: 'Turnover', foul: 'Foul', timeout: 'Timeout', period_end: 'End of period' }
export function describePlay(play: Pick<LivePlay, 'kind' | 'points' | 'player'>) {
  const action = play.kind === 'points' ? `+${play.points}` : playCopy[play.kind]
  return play.player ? `${action} · ${play.player}` : action
}

