'use client'

// Temporary browser harness: mount from an uncommitted app/clock-preview/page.tsx.
// All game requests are intercepted; no real game or authentication is used.
import { useEffect, useState } from 'react'
import { ClockOperator } from '@/components/clock-operator'
import { ScorekeeperConsole } from '@/components/scorekeeper-console'
import { clockRemaining, deviceId, withPending, type LiveState, type PendingPlay, type Participation, type OutboxItem } from '@/lib/live-scoring'

type Control = {
  offline: boolean; failure: number; delay: number; requests: { method: string; path: string; body: Record<string, unknown> }[];
  state: LiveState; now: () => number; online: (value: boolean) => void; takeover: () => void
}
declare global { interface Window { clockTest: Control } }
const gameId = 'clock-recovery-fixture'
const storageKey = 'shotclock:test:clock-server'

function install() {
  const originalFetch = window.fetch
  const now = () => performance.timeOrigin + performance.now()
  const team = (teamName: string) => ({ seasonTeamId: teamName, name: teamName, score: 0, teamFouls: 0, timeouts: 0, inBonus: false, players: ['Alex Cruz', 'Ben Santos', 'Chris Reyes'].map((name, index) => ({ rosterId: `${teamName}-${index}`, name, jersey: [7, 12, 24][index], participation: 'unmarked' as const, points: 0, rebounds: 0, assists: 0, steals: 0, blocks: 0, turnovers: 0, fouls: 0 })) })
  const operator = new URLSearchParams(location.search).get('role') === 'clock'
  const initial: LiveState = {
    gameId, status: 'live', version: 1, stage: 'preliminary', scheduledAt: null, leagueName: 'Clock recovery test',
    seasonName: 'Test', divisionName: 'Open', venueName: 'Test court', timeZone: 'Asia/Manila', seasonStatus: 'active',
    format: { periodCount: 4, periodMinutes: 10, overtimeMinutes: 5, bonusFouls: 5 }, period: 1,
    clock: { remainingMs: 600000, running: false, serverTime: new Date(now()).toISOString() },
    shotClock: { remainingMs: 24000, running: false, serverTime: new Date(now()).toISOString(), fullSeconds: 24, shortSeconds: 14, visible: true },
    table: { mode: operator ? 'split' : 'solo', clockEpoch: 1, scorerConnected: true, clockOperator: { deviceId: deviceId(), name: 'Test operator', connected: true } },
    home: team('Home'), away: team('Away'), periodScores: [{ period: 1, home: 0, away: 0 }], finalScore: null, bestPlayer: null, plays: [],
    scorer: { deviceId: deviceId(), name: 'Test scorer' }, live: true,
  }
  const control: Control = {
    offline: false, failure: 0, delay: 0, requests: [], state: JSON.parse(localStorage.getItem(storageKey) ?? 'null') ?? initial, now,
    online: (value) => {
      control.offline = !value
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value })
      window.dispatchEvent(new Event(value ? 'online' : 'offline'))
    },
    takeover: () => {
      control.state.table!.clockEpoch++
      control.state.table!.clockOperator!.deviceId = crypto.randomUUID()
      control.state.version++
      persist()
    },
  }
  const persist = () => localStorage.setItem(storageKey, JSON.stringify(control.state))
  window.clockTest = control
  function snapshot() {
    const result = structuredClone(control.state)
    for (const clock of [result.clock, result.shotClock]) {
      if (clock) { clock.remainingMs = clockRemaining(clock, Date.parse(clock.serverTime), now()); clock.serverTime = new Date(now()).toISOString() }
    }
    if (result.shotClock) result.shotClock.running = result.shotClock.running && result.shotClock.remainingMs > 0 && !!result.clock?.running && result.clock.remainingMs > 0
    return result
  }
  window.fetch = async (input, options) => {
    const path = String(input)
    if (!path.startsWith('/api/league/')) return originalFetch(input, options)
    if (!path.startsWith(`/api/league/games/${gameId}/live`)) throw new Error('The clock fixture blocks other league requests.')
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
    if (method === 'GET' && path.endsWith('/events')) return Response.json(control.state.plays)
    if (method === 'POST' && /\/(events|participation|correct|void)$/.test(path)) {
      const target = control.state.plays.find((play) => path.includes(play.id))
      let items: OutboxItem[] = []
      if (path.endsWith('/events')) items = (body.events as PendingPlay[]).map((play) => ({ type: 'play', play }))
      if (path.endsWith('/participation')) items = [{ type: 'participation', rosterId: String(body.rosterId), status: body.status as Participation }]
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
    if (method === 'POST' && /\/(clock|shot-clock)$/.test(path)) {
      if (body.epoch !== control.state.table!.clockEpoch) return Response.json({ error: 'Clock control changed' }, { status: 409 })
      const at = String(body.at)
      const next = { remainingMs: Number(body.remainingMs), running: Boolean(body.running), serverTime: at }
      if (path.endsWith('/shot-clock')) control.state.shotClock = { ...control.state.shotClock!, ...next, visible: Boolean(body.visible) }
      else {
        control.state.clock = next
        const shot = control.state.shotClock
        if (!next.running && shot?.running) control.state.shotClock = { ...shot, running: false, remainingMs: clockRemaining(shot, Date.parse(shot.serverTime), Date.parse(at)), serverTime: at }
      }
      control.state.version++
      persist()
    }
    return Response.json(snapshot())
  }
  return () => { window.fetch = originalFetch; Reflect.deleteProperty(navigator, 'onLine') }
}

export default function ClockRecoveryPreview() {
  const [ready, setReady] = useState(false)
  useEffect(() => { const cleanup = install(); queueMicrotask(() => setReady(true)); return cleanup }, [])
  if (!ready) return <p>Preparing clock fixture…</p>
  return new URLSearchParams(location.search).get('role') === 'clock' ? <ClockOperator gameId={gameId} /> : <ScorekeeperConsole gameId={gameId} />
}
