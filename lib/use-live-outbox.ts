'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { liveRequest } from '@/lib/live-request'
import { isCurrentScorer, legacyOutboxCount, recoverLegacyOutbox, type LiveState, nextBatch, readOutbox, saveOutbox, SCORER_MOVED, type OutboxItem, type PendingPlay } from '@/lib/live-scoring'
import { liveAccessDenied, settleSentPlays, withoutSentItems, retryableLiveError } from '@/lib/live-outbox'

export type RejectedPlay = { play: PendingPlay; error: string }

const subscribeOnline = (callback: () => void) => {
  window.addEventListener('online', callback)
  window.addEventListener('offline', callback)
  return () => { window.removeEventListener('online', callback); window.removeEventListener('offline', callback) }
}
export function useOnline() { return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true) }

// The scorer owns an ordered, synchronously persisted queue. Only transient failures retry.
export function useLiveOutbox({ gameId, userId, device, client, enabled }: {
  gameId: string; userId: string; device: string; client: QueryClient; enabled: boolean
}) {
  const path = `games/${gameId}/live`
  const online = useOnline()
  const [outbox, updateOutbox] = useState<OutboxItem[]>(() => readOutbox(gameId, userId))
  const queue = useRef(outbox)
  const setOutbox: Dispatch<SetStateAction<OutboxItem[]>> = useCallback((update) => {
    const next = typeof update === 'function' ? update(queue.current) : update
    queue.current = next
    saveOutbox(gameId, userId, next)
    updateOutbox(next)
  }, [gameId, userId])
  const [legacyCount, setLegacyCount] = useState(() => legacyOutboxCount(gameId))
  const [attempt, setAttempt] = useState(0)
  const [retryAt, setRetryAt] = useState<number | null>(null)
  const [syncProblem, setSyncProblem] = useState('')
  const [accessDenied, setAccessDenied] = useState(false)
  // Plays the server refused, kept on screen until the scorer has seen them.
  const [rejected, setRejected] = useState<RejectedPlay[]>([])
  const inFlight = useRef(0)
  const retryDelay = useRef(3000)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  const verifiedSnapshot = useCallback(() => {
    const snapshot = client.getQueryState<LiveState>(['league', path, userId])
    if (snapshot?.status !== 'success' || snapshot.fetchStatus !== 'idle') return
    if (isCurrentScorer(snapshot.data, gameId, userId, device)) return snapshot.data
  }, [client, device, gameId, path, userId])

  function recoverLegacy() {
    if (!mounted.current || accessDenied || !online || !enabled || queue.current.length || inFlight.current) return false
    const items = recoverLegacyOutbox(gameId, userId, device, verifiedSnapshot())
    if (!items) return false
    queue.current = items
    updateOutbox(items)
    setLegacyCount(0)
    return true
  }

  // This timer is independent of queue edits: recording a play must not cancel a retry.
  useEffect(() => {
    if (retryAt === null) return
    const timer = window.setTimeout(() => setRetryAt(null), Math.max(0, retryAt - performance.now()))
    return () => window.clearTimeout(timer)
  }, [retryAt])

  useEffect(() => {
    if (accessDenied || !enabled || !online || !outbox.length || inFlight.current || retryAt !== null) return
    // A denial or sign-out can evict the snapshot between render and this effect.
    if (!verifiedSnapshot()) return
    const batch = nextBatch(outbox)!
    inFlight.current = batch.items.length
    const send = async () => {
      const first = batch.items[0]
      try {
        const result = first.type === 'timeoutRequest'
          ? await liveRequest(`${path}/clock/commands`, client, userId, 'POST', first.command)
          : first.type === 'play'
          ? await liveRequest(`${path}/events`, client, userId, 'POST', { deviceId: device, events: batch.items.map((item) => item.type === 'play' ? item.play : null) })
          : first.type === 'void'
            ? await liveRequest(`${path}/events/${first.eventId}/void`, client, userId, 'POST', { deviceId: device })
            : first.type === 'participation'
              ? await liveRequest(`${path}/participation`, client, userId, 'POST', { deviceId: device, rosterId: first.rosterId, status: first.status })
              : await liveRequest(`${path}/events/${first.eventId}/correct`, client, userId, 'POST', { deviceId: device, commandId: first.commandId, expectedRevision: first.expectedRevision, event: first.event, reason: first.reason })
        if (!mounted.current) return
        // A batch saves its valid plays and names the rest, so one bad play never discards the others.
        const { rejected: refused = [], ...snapshot } = result as typeof result & { rejected?: { id: string; error: string }[] }
        client.setQueryData(['league', path, userId], snapshot)
        void client.invalidateQueries({ queryKey: ['league', `${path}/events`] })
        const ids = new Set(refused.map((item) => item.id))
        setOutbox((current) => settleSentPlays(current, batch.items, ids))
        if (refused.length) {
          const plays = new Map(batch.items.flatMap((item) => item.type === 'play' ? [[item.play.id, item.play] as const] : []))
          setRejected((current) => [...current, ...refused.flatMap((item) => { const play = plays.get(item.id); return play ? [{ play, error: item.error }] : [] })])
          toast.error(refused.length === 1 ? 'A play couldn’t be saved. Review it above the scoreboard.' : `${refused.length} plays couldn’t be saved. Review them above the scoreboard.`)
        }
        setSyncProblem('')
        retryDelay.current = 3000
      } catch (error) {
        if (!mounted.current) return
        if (liveAccessDenied(error)) {
          // Leave the persisted queue untouched. Reopening the game requires a fresh read.
          setAccessDenied(true)
          setSyncProblem('Access changed. Unsent changes remain on this device.')
          return
        }
        const message = error instanceof Error ? error.message : ''
        if (retryableLiveError(error) || message === SCORER_MOVED) {
          setSyncProblem(message === SCORER_MOVED ? 'Scoring moved to another device. Your unsent plays are retained.' : 'Couldn’t reach Shotclock. Changes are saved on this device. Retrying…')
          setRetryAt(performance.now() + retryDelay.current)
          retryDelay.current = Math.min(retryDelay.current * 2, 30000)
          if (message === SCORER_MOVED) void client.invalidateQueries({ queryKey: ['league', path] })
          return
        }
        setOutbox((current) => withoutSentItems(current, batch.items))
        void client.invalidateQueries({ queryKey: ['league', path] })
        void client.invalidateQueries({ queryKey: ['league', `${path}/events`] })
        toast.error(`A change couldn’t be saved: ${message || 'please try again.'}`)
      } finally {
        inFlight.current = 0
        if (mounted.current) setAttempt((value) => value + 1)
      }
    }
    void send()
  }, [outbox, online, accessDenied, enabled, retryAt, attempt, client, device, path, userId, verifiedSnapshot, setOutbox])

  return { outbox, setOutbox, legacyCount, recoverLegacy, online, syncProblem: outbox.length ? syncProblem : '', inFlight, rejected, dismissRejected: () => setRejected([]) }
}
