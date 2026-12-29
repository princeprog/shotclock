'use client'

// Temporary browser harness: mount from an uncommitted app/stats-preview/page.tsx.
// All game requests are intercepted; no real game or authentication is used.
import { useEffect, useState } from 'react'
import { ScorekeeperConsole } from '@/components/scorekeeper-console'
import { deviceId, hasPlays, withPending, type LiveState, type PendingPlay, type OutboxItem } from '@/lib/live-scoring'

type Control = {
  offline: boolean; failure: number; delay: number; requests: { method: string; path: string; body: Record<string, unknown> }[];
  state: LiveState; now: () => number; online: (value: boolean) => void; takeover: () => void
}
declare global { interface Window { statsTest: Control } }
const userId = 'test-scorer'
const gameId = 'statistics-fixture'
const storageKey = 'shotclock:test:stats-server'

function install() {
  const originalFetch = window.fetch
  const now = () => performance.timeOrigin + performance.now()
  const team = (teamName: string) => ({ seasonTeamId: teamName, name: teamName, score: 0, teamFouls: 0, timeouts: 0, inBonus: false, players: ['Alex Cruz', 'Ben Santos', 'Chris Reyes'].map((name, index) => ({ rosterId: `${teamName}-${index}`, name, jersey: [7, 12, 24][index], participation: 'unmarked' as const, points: 0, rebounds: 0, assists: 0, steals: 0, blocks: 0, turnovers: 0, fouls: 0 })) })
  const initial: LiveState = {
    gameId, status: 'live', version: 1, stage: 'preliminary', scheduledAt: null, leagueName: 'Statistics test',
    seasonName: 'Test', divisionName: 'Open', venueName: 'Test court', timeZone: 'Asia/Manila', seasonStatus: 'active',
    format: { periodCount: 4, periodMinutes: 10, overtimeMinutes: 5, bonusFouls: 5 }, period: 1,
    home: team('Home'), away: team('Away'), periodScores: [{ period: 1, home: 0, away: 0 }], finalScore: null, bestPlayer: null, plays: [],
    scorer: { userId, deviceId: deviceId(), name: 'Test scorer' }, live: true,
  }
  const control: Control = {
    offline: false, failure: 0, delay: 0, requests: [], state: JSON.parse(localStorage.getItem(storageKey) ?? 'null') ?? initial, now,
    online: (value) => {
      control.offline = !value
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value })
      window.dispatchEvent(new Event(value ? 'online' : 'offline'))
    },
    takeover: () => {
      control.state.scorer = { userId: 'other-scorer', deviceId: deviceId(), name: 'Other scorer' }
      control.state.version++
      persist()
    },
  }
  const persist = () => localStorage.setItem(storageKey, JSON.stringify(control.state))
  window.statsTest = control
  window.fetch = async (input, options) => {
    const path = String(input)
    if (!path.startsWith('/api/league/')) return originalFetch(input, options)
    if (!path.startsWith(`/api/league/games/${gameId}/live`)) throw new Error('The statistics fixture blocks other league requests.')
    const method = options?.method ?? 'GET'
    const body = JSON.parse(String(options?.body ?? '{}')) as Record<string, unknown>
    control.requests.push({ method, path, body })
    if (control.offline) throw new TypeError('Test network is offline')
    if (control.delay) await new Promise<void>((resolve, reject) => {
      const finish = () => { options?.signal?.removeEventListener('abort', abort); resolve() }
      const timer = window.setTimeout(finish, control.delay)
      const abort = () => { window.clearTimeout(timer); reject(new DOMException('Test timeout', 'AbortError')) }
      if (options?.signal?.aborted) abort()
      else options?.signal?.addEventListener('abort', abort, { once: true })
    })
    if (control.failure) return Response.json({ error: 'Simulated server failure' }, { status: control.failure })
    if (method === 'POST' && path.endsWith('/claim')) {
      control.state.scorer = { userId, deviceId: deviceId(), name: 'Test scorer' }
      control.state.version++
      persist()
    }
    if (method === 'GET' && path.endsWith('/events')) return Response.json(control.state.plays)
    if (method === 'POST' && /\/(events|correct|void)$/.test(path)) {
      const target = control.state.plays.find((play) => path.includes(play.id))
      let items: OutboxItem[] = []
      if (path.endsWith('/events')) items = (body.events as PendingPlay[]).map((play) => ({ type: 'play', play }))
      if (path.endsWith('/void') && target) items = [{ type: 'void', eventId: target.id }]
      if (path.endsWith('/correct') && target) items = [{ type: 'correct', eventId: target.id, commandId: String(body.commandId), expectedRevision: Number(body.expectedRevision), previous: target, event: body.event as PendingPlay }]
      const next = withPending(control.state, items)
      if (path.endsWith('/correct') && target) {
        const changed = next.plays.find((play) => play.id === target.id)!
        changed.corrections = [...(target.corrections ?? []), { id: String(body.commandId), revision: changed.revision!, before: { ...target, kind: target.kind as PendingPlay['kind'] }, after: { ...changed, kind: changed.kind as PendingPlay['kind'] }, reason: String(body.reason ?? ''), by: 'Test scorer', at: new Date().toISOString() }]
      }
      next.plays = next.plays.map((play, index) => ({ ...play, pending: false, sequence: play.sequence || next.plays.length - index }))
      control.state = { ...next, version: next.version + 1 }
      persist()
    }
    if (method === 'POST' && path.endsWith('/period')) {
      control.state.period++
      control.state.home = { ...control.state.home, teamFouls: 0, inBonus: false }
      control.state.away = { ...control.state.away, teamFouls: 0, inBonus: false }
      control.state.periodScores.push({ period: control.state.period, home: 0, away: 0 })
      control.state.version++
      persist()
    }
    if (method === 'POST' && path.endsWith('/finish')) {
      const played = new Set(body.played as string[] | undefined)
      const settle = (team: LiveState['home']) => ({ ...team, players: team.players.map((player) => ({ ...player, participation: hasPlays(player) || played.has(player.rosterId) ? 'played' as const : 'dnp' as const })) })
      control.state = { ...control.state, status: 'completed', home: settle(control.state.home), away: settle(control.state.away), finalScore: { home: control.state.home.score, away: control.state.away.score }, version: control.state.version + 1 }
      persist()
    }
    return Response.json(control.state)
  }
  return () => { window.fetch = originalFetch; Reflect.deleteProperty(navigator, 'onLine') }
}

export default function StatisticsPreview() {
  const [ready, setReady] = useState(false)
  useEffect(() => { const cleanup = install(); queueMicrotask(() => setReady(true)); return cleanup }, [])
  if (!ready) return <p>Preparing statistics fixture…</p>
  return <ScorekeeperConsole gameId={gameId} userId={userId} />
}
