'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { leagueRequest } from '@/lib/league-client'
import { liveRequest } from '@/lib/live-request'
import { isClockItem, nextBatch, readOutbox, saveOutbox, SCORER_MOVED, type LiveState, type OutboxItem, type OutboxRole } from '@/lib/live-scoring'
import { readClockRecovery, saveClockRecovery, staleClockItems, withoutSentItems, retryableLiveError, type ClockRecovery } from '@/lib/clock-recovery'

const subscribeOnline = (callback: () => void) => {
  window.addEventListener('online', callback)
  window.addEventListener('offline', callback)
  return () => { window.removeEventListener('online', callback); window.removeEventListener('offline', callback) }
}
export function useOnline() { return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true) }

// Each role owns an ordered, synchronously persisted queue. Only transient failures retry.
export function useLiveOutbox({ gameId, role, device, client, enabled, state }: {
  gameId: string; role: OutboxRole; device: string; client: QueryClient; enabled: boolean; state?: LiveState
}) {
  const path = `games/${gameId}/live`
  const online = useOnline()
  const [outbox, updateOutbox] = useState<OutboxItem[]>(() => {
    const items = readOutbox(gameId, role)
    const stale = staleClockItems(items, state, device)
    if (!stale.length) return items
    try { saveClockRecovery(gameId, role, { message: 'Clock control changed while this page was closed. Unsent clock changes were discarded. Compare both clocks with the venue clock.' }, localStorage) } catch { /* Storage may be unavailable. */ }
    const kept = withoutSentItems(items, stale)
    saveOutbox(gameId, kept, role)
    return kept
  })
  const queue = useRef(outbox)
  const setOutbox: Dispatch<SetStateAction<OutboxItem[]>> = useCallback((update) => {
    const next = typeof update === 'function' ? update(queue.current) : update
    queue.current = next
    saveOutbox(gameId, next, role)
    updateOutbox(next)
  }, [gameId, role])
  const [recovery, updateRecovery] = useState<ClockRecovery | null>(() => {
    try { return readClockRecovery(gameId, role, localStorage) } catch { return null }
  })
  const setRecovery = useCallback((value: ClockRecovery | null) => {
    try { saveClockRecovery(gameId, role, value, localStorage) } catch { /* Keep the in-memory notice. */ }
    updateRecovery(value)
  }, [gameId, role])
  const reportRecovery = useCallback((message: string) => setRecovery({ message }), [setRecovery])
  const clearRecovery = useCallback(() => setRecovery(null), [setRecovery])
  const [attempt, setAttempt] = useState(0)
  const [retryAt, setRetryAt] = useState<number | null>(null)
  const [syncProblem, setSyncProblem] = useState('')
  const inFlight = useRef(0)
  const retryDelay = useRef(3000)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  useEffect(() => client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.query.queryKey[0] !== 'league' || event.query.queryKey[1] !== path) return
    const fresh = event.query.state.data as LiveState | undefined
    const stale = staleClockItems(queue.current, fresh, device)
    if (!stale.length) return
    // Persist the reason before removing commands, so refresh cannot erase the warning.
    reportRecovery('Clock control changed. Unsent clock changes from the previous operator were discarded. Compare both clocks with the venue clock.')
    setOutbox((current) => withoutSentItems(current, stale))
  }), [client, path, device, reportRecovery, setOutbox])

  // This timer is independent of queue edits: recording a play must not cancel a retry.
  useEffect(() => {
    if (retryAt === null) return
    const timer = window.setTimeout(() => setRetryAt(null), Math.max(0, retryAt - performance.now()))
    return () => window.clearTimeout(timer)
  }, [retryAt])

  useEffect(() => {
    if (!enabled || !online || !outbox.length || inFlight.current || retryAt !== null || staleClockItems(outbox, state, device).length) return
    const batch = nextBatch(outbox)!
    inFlight.current = batch.items.length
    const send = async () => {
      const first = batch.items[0]
      try {
        const result = first.type === 'play'
          ? await liveRequest(`${path}/events`, client, 'POST', { deviceId: device, events: batch.items.map((item) => item.type === 'play' ? item.play : null) })
          : first.type === 'void'
            ? await liveRequest(`${path}/events/${first.eventId}/void`, client, 'POST', { deviceId: device })
            : first.type === 'participation'
              ? await liveRequest(`${path}/participation`, client, 'POST', { deviceId: device, rosterId: first.rosterId, status: first.status })
              : first.type === 'correct'
                ? await liveRequest(`${path}/events/${first.eventId}/correct`, client, 'POST', { deviceId: device, commandId: first.commandId, expectedRevision: first.expectedRevision, event: first.event, reason: first.reason })
                : first.type === 'shot-clock'
              ? await liveRequest(`${path}/shot-clock`, client, 'POST', { deviceId: device, commandId: first.commandId, epoch: first.epoch, running: first.running, remainingMs: first.remainingMs, visible: first.visible, at: first.at })
              : await liveRequest(`${path}/clock`, client, 'POST', { deviceId: device, epoch: first.epoch, running: first.running, remainingMs: first.remainingMs, at: first.at })
        if (!mounted.current) return
        client.setQueryData(['league', path], result)
        if (!isClockItem(first)) void client.invalidateQueries({ queryKey: ['league', `${path}/events`] })
        setOutbox((current) => withoutSentItems(current, batch.items))
        setSyncProblem('')
        retryDelay.current = 3000
      } catch (error) {
        if (!mounted.current) return
        const message = error instanceof Error ? error.message : ''
        if (retryableLiveError(error) || message === SCORER_MOVED) {
          setSyncProblem(message === SCORER_MOVED ? 'Scoring moved to another device. Your unsent plays are retained.' : 'Couldn’t reach Shotclock. Changes are saved on this device. Retrying…')
          setRetryAt(performance.now() + retryDelay.current)
          retryDelay.current = Math.min(retryDelay.current * 2, 30000)
          if (message === SCORER_MOVED) void client.invalidateQueries({ queryKey: ['league', path] })
          return
        }
        if (isClockItem(first)) {
          reportRecovery('Some clock changes could not be saved. Dependent clock changes were discarded. Compare both clocks with the venue clock before continuing.')
          setOutbox((current) => current.filter((item) => !isClockItem(item) || item.epoch !== first.epoch))
          void client.invalidateQueries({ queryKey: ['league', path] })
        } else {
          setOutbox((current) => withoutSentItems(current, batch.items))
          void client.invalidateQueries({ queryKey: ['league', path] })
          void client.invalidateQueries({ queryKey: ['league', `${path}/events`] })
          toast.error(`A change couldn’t be saved: ${message || 'please try again.'}`)
        }
      } finally {
        inFlight.current = 0
        if (mounted.current) setAttempt((value) => value + 1)
      }
    }
    void send()
  }, [outbox, online, enabled, retryAt, attempt, client, device, path, state, setOutbox, reportRecovery])

  return { outbox, setOutbox, online, syncProblem: outbox.length ? syncProblem : '', inFlight, recovery, reportRecovery, clearRecovery }
}

// While a table has two roles, each role device reports in every five seconds so the other can see it is connected.
export function useHeartbeat(gameId: string, client: QueryClient, device: string, active: boolean) {
  useEffect(() => {
    if (!active) return
    const send = () => { void leagueRequest(`games/${gameId}/live/heartbeat`, client, 'POST', { deviceId: device }).catch(() => {}) }
    send()
    const timer = window.setInterval(send, 5000)
    return () => window.clearInterval(timer)
  }, [active, gameId, client, device])
}
