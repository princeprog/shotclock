import { browserStorage } from './live-scoring.ts'

// Who is on the court, by roster ID: true is on, false came off. Players who never came on are missing,
// so the same map also says who played. It stays on the scoring device and works offline.
export type Lineup = Record<string, boolean>
export const COURT_SIZE = 5

const lineupKey = (gameId: string, userId: string) => `shotclock:on-court:${userId}:${gameId}`

export function readLineup(gameId: string, userId: string, storage = browserStorage()): Lineup {
  try {
    const value: unknown = JSON.parse(storage?.getItem(lineupKey(gameId, userId)) ?? '{}')
    return value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).filter(([, on]) => typeof on === 'boolean')) : {}
  } catch { return {} }
}

export function saveLineup(gameId: string, userId: string, lineup: Lineup, storage = browserStorage()) {
  try { storage?.setItem(lineupKey(gameId, userId), JSON.stringify(lineup)) } catch { /* The lineup stays in memory for this session. */ }
}

export function substitute(lineup: Lineup, inId: string, outId?: string): Lineup {
  return { ...lineup, ...(outId && { [outId]: false }), [inId]: true }
}

// Everyone who has been on the court, ticked for the finish checklist.
export const appeared = (lineup: Lineup) => Object.fromEntries(Object.keys(lineup).map((id) => [id, true]))
