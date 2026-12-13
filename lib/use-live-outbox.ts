'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { liveRequest } from '@/lib/live-request'
import { nextBatch, readOutbox, saveOutbox, SCORER_MOVED, type OutboxItem } from '@/lib/live-scoring'
import { liveAccessDenied, withoutSentItems, retryableLiveError } from '@/lib/live-outbox'

const subscribeOnline = (callback: () => void) => {
  window.addEventListener('online', callback)
  window.addEventListener('offline', callback)
  return () => { window.removeEventListener('online', callback); window.removeEventListener('offline', callback) }
}
export function useOnline() { return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true) }

// The scorer owns an ordered, synchronously persisted queue. Only transient failures retry.
export function useLiveOutbox({ gameId, device, client, enabled }: {
  gameId: string; device: string; client: QueryClient; enabled: boolean
}) {
  const path = `games/${gameId}/live`
  const online = useOnline()
  const [outbox, updateOutbox] = useState<OutboxItem[]>(() => readOutbox(gameId))
  const queue = useRef(outbox)
  const setOutbox: Dispatch<SetStateAction<OutboxItem[]>> = useCallback((update) => {
    const next = typeof update === 'function' ? update(queue.current) : update
    queue.current = next
    saveOutbox(gameId, next)
    updateOutbox(next)
  }, [gameId])
  const [attempt, setAttempt] = useState(0)
  const [retryAt, setRetryAt] = useState<number | null>(null)
  const [syncProblem, setSyncProblem] = useState('')
  const [accessDenied, setAccessDenied] = useState(false)
  const inFlight = useRef(0)
  const retryDelay = useRef(3000)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  // This timer is independent of queue edits: recording a play must not cancel a retry.
  useEffect(() => {
    if (retryAt === null) return
    const timer = window.setTimeout(() => setRetryAt(null), Math.max(0, retryAt - performance.now()))
    return () => window.clearTimeout(timer)
  }, [retryAt])

  useEffect(() => {
    if (accessDenied || !enabled || !online || !outbox.length || inFlight.current || retryAt !== null) return
    // A denial or sign-out can evict the snapshot between render and this effect.
    const snapshot = client.getQueryState(['league', path])
    if (snapshot?.status !== 'success' || snapshot.fetchStatus !== 'idle') return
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
              : await liveRequest(`${path}/events/${first.eventId}/correct`, client, 'POST', { deviceId: device, commandId: first.commandId, expectedRevision: first.expectedRevision, event: first.event, reason: first.reason })
        if (!mounted.current) return
        client.setQueryData(['league', path], result)
        void client.invalidateQueries({ queryKey: ['league', `${path}/events`] })
        setOutbox((current) => withoutSentItems(current, batch.items))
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
  }, [outbox, online, accessDenied, enabled, retryAt, attempt, client, device, path, setOutbox])

  return { outbox, setOutbox, online, syncProblem: outbox.length ? syncProblem : '', inFlight }
}
