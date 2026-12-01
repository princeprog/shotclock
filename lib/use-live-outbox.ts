'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { LeagueRequestError, leagueRequest } from '@/lib/league-client'
import { liveRequest } from '@/lib/live-request'
import { isClockItem, nextBatch, readOutbox, saveOutbox, SCORER_MOVED, type OutboxItem, type OutboxRole } from '@/lib/live-scoring'

const subscribeOnline = (callback: () => void) => {
  window.addEventListener('online', callback)
  window.addEventListener('offline', callback)
  return () => { window.removeEventListener('online', callback); window.removeEventListener('offline', callback) }
}
export function useOnline() { return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true) }

// Matches the API's conflicts for clock changes made before clock control moved to another device.
const CLOCK_MOVED = /clock control changed|another device runs the clocks/i

// Sends one role's queue in order. Network failures retry with a growing delay. Clock changes made under an old clock
// owner are dropped together, and any other rejected change is dropped and reported.
export function useLiveOutbox({ gameId, role, device, client, enabled }: { gameId: string; role: OutboxRole; device: string; client: QueryClient; enabled: boolean }) {
  const path = `games/${gameId}/live`
  const online = useOnline()
  const [outbox, setOutbox] = useState<OutboxItem[]>(() => readOutbox(gameId, role))
  const [retry, setRetry] = useState(0)
  const [syncProblem, setSyncProblem] = useState('')
  const inFlight = useRef(0)
  const retryDelay = useRef(3000)
  useEffect(() => { saveOutbox(gameId, outbox, role) }, [gameId, outbox, role])

  useEffect(() => {
    if (!enabled || !online || !outbox.length || inFlight.current) return
    const batch = nextBatch(outbox)!
    inFlight.current = batch.items.length
    let timer = 0
    const send = async () => {
      const first = batch.items[0]
      try {
        const result = first.type === 'play'
          ? await liveRequest(`${path}/events`, client, 'POST', { deviceId: device, events: batch.items.map((item) => item.type === 'play' ? item.play : null) })
          : first.type === 'void'
            ? await liveRequest(`${path}/events/${first.eventId}/void`, client, 'POST', { deviceId: device })
            : first.type === 'shot-clock'
              ? await liveRequest(`${path}/shot-clock`, client, 'POST', { deviceId: device, commandId: first.commandId, epoch: first.epoch, running: first.running, remainingMs: first.remainingMs, visible: first.visible, at: first.at })
              : await liveRequest(`${path}/clock`, client, 'POST', { deviceId: device, epoch: first.epoch, running: first.running, remainingMs: first.remainingMs, at: first.at })
        client.setQueryData(['league', path], result)
        setOutbox((current) => current.slice(batch.items.length))
        setSyncProblem('')
        retryDelay.current = 3000
      } catch (error) {
        const message = error instanceof Error ? error.message : ''
        if (message === SCORER_MOVED) { void client.invalidateQueries({ queryKey: ['league', path] }); return }
        if (isClockItem(first) && CLOCK_MOVED.test(message)) {
          setOutbox((current) => current.filter((item) => !isClockItem(item)))
          toast.warning('Clock control moved, so this device’s unsent clock changes were discarded. Check the clocks.')
          void client.invalidateQueries({ queryKey: ['league', path] })
          return
        }
        if (error instanceof TypeError || (error instanceof Error && error.name === 'AbortError') ||
          (error instanceof LeagueRequestError && (error.status >= 500 || error.status === 429 || error.status === 408)) || /unavailable|too many/i.test(message)) {
          setSyncProblem('Couldn’t reach Shotclock. Retrying…')
          timer = window.setTimeout(() => setRetry((value) => value + 1), retryDelay.current)
          retryDelay.current = Math.min(retryDelay.current * 2, 30000)
          return
        }
        setOutbox((current) => current.slice(batch.items.length))
        toast.error(`A change couldn’t be saved: ${message || 'please try again.'}`)
      } finally {
        inFlight.current = 0
      }
    }
    void send()
    return () => window.clearTimeout(timer)
  }, [outbox, online, enabled, retry, client, device, path])

  return { outbox, setOutbox, online, syncProblem, inFlight }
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
