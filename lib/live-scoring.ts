import type { LeagueRole, GamePermissions } from './official-roles'
import type { Timers } from './timers'
export type GameTiming = Timers & { operatorOffline:boolean;serverNow:number;epoch:number;revision:number;changedAt:number;operator:{userId:string;deviceId:string;name:string;seenAt:string|null}|null }
// Shapes returned by the live scoring API and the device-side queue of changes waiting to be sent.
export type PlayKind = 'points' | 'rebound' | 'assist' | 'steal' | 'block' | 'turnover' | 'foul' | 'timeout'
export type Participation = 'played' | 'dnp' | 'unmarked'
export type PlayCorrectionValue = { kind: PlayKind; points: number | null; seasonTeamId: string | null; rosterId: string | null; period: number; clockMs: number | null }
export type PlayCorrection = { id: string; revision: number; before: PlayCorrectionValue; after: PlayCorrectionValue; reason: string | null; by: string; at: string }
export type LivePlayer = { participation?: Participation; rosterId: string; name: string; jersey: number | null; points: number; rebounds: number; assists: number; steals: number; blocks: number; turnovers: number; fouls: number }
export type LiveTeam = { seasonTeamId: string | null; name: string; score: number; teamFouls: number; timeouts: number; inBonus: boolean; players: LivePlayer[] }
export type LivePlay = { revision?: number; corrections?: PlayCorrection[]; id: string; sequence: number; kind: PlayKind | 'period_end'; points: number | null; seasonTeamId: string | null; rosterId: string | null; player: string | null; period: number; clockMs: number | null; voided: boolean; pending?: boolean }
type ClockSide = Pick<LiveTeam, 'name' | 'score' | 'teamFouls' | 'timeouts' | 'inBonus'>
export type LinkedTimeout = { id: string; side: 'home' | 'away'; period: number; status: 'pending' | 'active' | 'completed' | 'cancelled' }
export type TimekeeperState = Pick<LiveState, 'gameId' | 'status' | 'version' | 'leagueName' | 'divisionName' | 'seasonName' | 'format' | 'period' | 'timing' | 'linkedTimeout' | 'timingAvailable' | 'receipt' | 'finalScore'> & {
  role: 'timekeeper'
  permissions: GamePermissions
  home: ClockSide
  away: ClockSide
}
export type LiveView = LiveState | TimekeeperState
export type LiveState = {
  role?: Exclude<LeagueRole, 'timekeeper'>
  permissions?: GamePermissions
  // Browser-only measurements; never sent back to the API or persisted with plays.
  timingAvailable?: boolean
  timing?: GameTiming | null
  linkedTimeout?: LinkedTimeout | null
  receipt?: { receivedAt: number; roundTripMs: number; receivedWallAt?: number }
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
  home: LiveTeam
  away: LiveTeam
  periodScores: { period: number; home: number; away: number }[]
  finalScore: { home: number; away: number } | null
  forfeit?: 'home' | 'away' | null
  bestPlayer: (LivePlayer & { seasonTeamId: string | null; teamName: string }) | null
  plays: LivePlay[]
  // Plays that still count, excluding period changes. Cancelling a game discards exactly this many.
  recordedPlays?: number
  scorer: { userId: string | null; deviceId: string; name: string | null; claimId?: string } | null
  live: boolean
}
export type PendingPlay = { id: string; kind: PlayKind; points?: number; seasonTeamId: string; rosterId?: string; period: number; clockMs: number | null; recordedAt: string }
export type TimeoutRequest = {
  deviceId: string; commandId: string; period: number; epoch: number; revision: number; scorerClaimId: string; at: number
} & ({ action: 'requestTimeout'; seasonTeamId: string } | { action: 'withdrawTimeout'; timeoutId: string })
export type OutboxItem = { type: 'play'; play: PendingPlay } | { type: 'void'; eventId: string; previous?: LivePlay; sourceVersion?: number } | { type: 'participation'; rosterId: string; status: Participation } | { type: 'correct'; eventId: string; commandId: string; expectedRevision: number; previous: LivePlay; sourceVersion?: number; event: PendingPlay; reason?: string } | { type: 'timeoutRequest'; command: TimeoutRequest }
// Matches the API's conflict message when another device has taken over the game.
export const SCORER_MOVED = 'This game is being scored on another device.'
// A player's fifth personal foul disqualifies them: no more plays can be recorded for them unless a foul is undone.
export const FOUL_LIMIT = 5
export const fouledOut = (player: Pick<LivePlayer, 'fouls'>) => player.fouls >= FOUL_LIMIT
export type PlayTap = Pick<PendingPlay, 'kind' | 'points' | 'seasonTeamId' | 'rosterId' | 'period'> & { at: number }
export function playTap(play: Omit<PlayTap, 'at'>): PlayTap {
  return { ...play, at: performance.now() }
}
export function isRepeatTap(last: PlayTap | null, tap: PlayTap) {
  return !!last && tap.at - last.at < 300 && last.period === tap.period && last.kind === tap.kind &&
    last.points === tap.points && last.seasonTeamId === tap.seasonTeamId && last.rosterId === tap.rosterId
}

// Match an undo after sync. The player's appearance survives even if their only
// statistic was removed before it reached the server. Later DNP edits still win.
export function undoQueuedPlay(queue: OutboxItem[], id: string) {
  const index = queue.findIndex((item) => item.type === 'play' && item.play.id === id)
  const item = queue[index]
  if (item?.type !== 'play') return queue
  if (!item.play.rosterId) return queue.toSpliced(index, 1)
  return queue.with(index, { type: 'participation', rosterId: item.play.rosterId, status: 'played' })
}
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
export function isCurrentScorer(state: LiveState | undefined, gameId: string, userId: string, device: string) {
  return !!userId && !!device && state?.gameId === gameId && state.status === 'live' && state.scorer?.userId === userId && state.scorer.deviceId === device
}

const legacyKey = (gameId: string) => `shotclock:live-outbox:${gameId}`
const outboxKey = (gameId: string, userId: string) => `shotclock:live-outbox:${userId}:${gameId}`

function readQueue(key: string, storage?: QueueStorage): OutboxItem[] {
  try {
    const value: unknown = JSON.parse(storage?.getItem(key) ?? '[]')
    return Array.isArray(value) ? value.filter((item) => item && (['play', 'void', 'participation', 'correct'].includes(item.type) ||
      (item.type === 'timeoutRequest' && ['requestTimeout', 'withdrawTimeout'].includes(item.command?.action)))) as OutboxItem[] : []
  } catch { return [] }
}

export function readOutbox(gameId: string, userId: string, storage = browserStorage()) {
  return readQueue(outboxKey(gameId, userId), storage)
}

export function saveOutbox(gameId: string, userId: string, items: OutboxItem[], storage = browserStorage()) {
  try {
    const key = outboxKey(gameId, userId)
    if (items.length) storage?.setItem(key, JSON.stringify(items))
    else storage?.removeItem(key)
  } catch { /* The queue stays in memory for this session. */ }
}

// Game-only queues have no reliable owner. They stay separate until the scorer explicitly claims them.
export function legacyOutboxCount(gameId: string, storage = browserStorage()) {
  return readQueue(legacyKey(gameId), storage).length
}

export function recoverLegacyOutbox(gameId: string, userId: string, device: string, state: LiveState | undefined, storage = browserStorage()) {
  if (!storage || !isCurrentScorer(state, gameId, userId, device)) return null
  const items = readQueue(legacyKey(gameId), storage)
  const key = outboxKey(gameId, userId)
  try {
    if (!items.length || storage.getItem(key) !== null) return null
    // Never remove the only persisted copy, even if quota or privacy settings block storage.
    const serialized = JSON.stringify(items)
    storage.setItem(key, serialized)
    if (storage.getItem(key) !== serialized) return null
    storage.removeItem(legacyKey(gameId))
    return items
  } catch { return null }
}

// The next request to send: consecutive plays go together (at most 100); other statistics changes go alone.
export function nextBatch(outbox: OutboxItem[]) {
  const first = outbox[0]
  if (!first) return null
  if (first.type !== 'play') return { items: [first] }
  const end = outbox.findIndex((item) => item.type !== 'play')
  return { items: outbox.slice(0, Math.min(end === -1 ? outbox.length : end, 100)) }
}

function addPlay(team: LiveTeam, play: PendingPlay, state: LiveState, sign: 1 | -1): LiveTeam {
  const points = play.kind === 'points' ? (play.points ?? 0) * sign : 0
  return {
    ...team,
    score: team.score + points,
    teamFouls: team.teamFouls + (play.kind === 'foul' && play.period >= Math.min(state.period, state.format.periodCount) && play.period <= state.period ? sign : 0),
    timeouts: team.timeouts + (play.kind === 'timeout' ? sign : 0),
    players: team.players.map((player) => {
      if (player.rosterId !== play.rosterId || play.kind === 'timeout') return player
      const key = statKey[play.kind]
      return { ...player, ...(sign === 1 ? { participation: 'played' as const } : {}), [key]: player[key] + (play.kind === 'points' ? points : sign) }
    }),
  }
}

// Shows queued statistics changes on top of the last state the API sent.
export function withPending(state: LiveState, outbox: OutboxItem[]): LiveState {
  let linkedTimeout = state.linkedTimeout
  let home = state.home
  let away = state.away
  let plays = state.plays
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
    if (item.type === 'timeoutRequest') {
      const c = item.command
      if (!state.timing || c.scorerClaimId !== state.scorer?.claimId || c.deviceId !== state.scorer?.deviceId ||
        c.epoch !== state.timing.epoch || c.period !== state.period) continue
      if (c.action === 'withdrawTimeout') {
        if (linkedTimeout?.id === c.timeoutId && linkedTimeout.status === 'pending')
          linkedTimeout = { ...linkedTimeout, status: 'cancelled' }
      } else if (c.commandId !== linkedTimeout?.id && state.timing.revision === c.revision &&
        linkedTimeout?.status !== 'pending' && linkedTimeout?.status !== 'active') {
        linkedTimeout = { id: c.commandId, period: c.period, side: c.seasonTeamId === home.seasonTeamId ? 'home' : 'away', status: 'pending' }
      }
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
      if (item.play.seasonTeamId === home.seasonTeamId) home = addPlay(home, item.play, state, 1)
      else away = addPlay(away, item.play, state, 1)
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
    if (target.seasonTeamId === home.seasonTeamId) home = addPlay(home, reversed, state, -1)
    else away = addPlay(away, reversed, state, -1)
    addPeriodPoints(reversed, -1)
    if (item.type === 'correct') {
      if (item.event.seasonTeamId === home.seasonTeamId) home = addPlay(home, item.event, state, 1)
      else away = addPlay(away, item.event, state, 1)
      addPeriodPoints(item.event, 1)
      const corrected: LivePlay = { ...target, ...item.event, points: item.event.points ?? null, rosterId: item.event.rosterId ?? null,
        player: playerName(item.event.rosterId), revision: item.expectedRevision + 1, pending: true }
      plays = plays.some((play) => play.id === item.eventId) ? plays.map((play) => play.id === item.eventId ? corrected : play) : [corrected, ...plays]
    } else {
      if (linkedTimeout?.id === target.id) linkedTimeout = { ...linkedTimeout, status: 'cancelled' }
      const undone = { ...target, voided: true, pending: true }
      plays = plays.some((play) => play.id === item.eventId) ? plays.map((play) => play.id === item.eventId ? undone : play) : [undone, ...plays]
    }
  }
  const bonus = state.format.bonusFouls
  return { ...state, linkedTimeout, plays, periodScores, home: { ...home, inBonus: away.teamFouls >= bonus }, away: { ...away, inBonus: home.teamFouls >= bonus } }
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

