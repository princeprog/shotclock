'use client'

import { useEffect, useRef, useState } from 'react'
import { clockRemaining, type LiveClock, type LiveState } from '@/lib/live-scoring'
import { anchorFrom, chooseAnchor, serverTimeAt, timingDiscontinuity } from '@/lib/live-timing'

// Wall time is used only to detect sleep/clock changes, never to advance a countdown.
export function useLiveTime(reading: LiveState | undefined, onResume: () => void, onTick: (serverNow: number) => void, active: boolean) {
  const [frame, setFrame] = useState(() => ({ anchor: anchorFrom(reading), monotonic: performance.now(), resumedAt: null as number | null }))
  const latest = useRef({ reading, onResume, onTick, active })
  const anchor = useRef(frame.anchor)
  const lastCommand = useRef(0)
  useEffect(() => { latest.current = { reading, onResume, onTick, active } })
  useEffect(() => {
    let previous = { monotonic: performance.now(), wall: Date.now() }
    let resumedAt: number | null = null
    let hiddenAt: number | null = document.hidden ? previous.monotonic : null
    let lastPaint = 0
    const tick = (forceResume = false) => {
      const current = { monotonic: performance.now(), wall: Date.now() }
      if (forceResume || timingDiscontinuity(previous, current)) {
        resumedAt = current.monotonic
        latest.current.onResume()
      }
      previous = current
      const next = chooseAnchor(anchor.current, latest.current.reading, resumedAt)
      if (resumedAt !== null && next && next.monotonicMs - next.roundTripMs >= resumedAt) resumedAt = null
      const changedAnchor = anchor.current !== next
      anchor.current = next
      if (latest.current.active || changedAnchor || forceResume || current.monotonic - lastPaint >= 1000) {
        lastPaint = current.monotonic
        setFrame({ anchor: next, monotonic: current.monotonic, resumedAt })
      }
      // Let a fresh response establish the clock's ownership and time after suspension.
      if (resumedAt === null && next) latest.current.onTick(serverTimeAt(next, current.monotonic))
    }
    const visibility = () => {
      if (document.hidden) hiddenAt = performance.now()
      else {
        const suspended = hiddenAt !== null && performance.now() - hiddenAt > 2000
        hiddenAt = null
        tick(suspended)
      }
    }
    const pageshow = (event: PageTransitionEvent) => tick(event.persisted)
    const timer = window.setInterval(() => tick(), 100)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pageshow', pageshow)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pageshow', pageshow)
    }
  }, [])
  const now = serverTimeAt(frame.anchor, frame.monotonic) || Date.parse(reading?.clock?.serverTime ?? '') || 0
  function currentTime() { return serverTimeAt(anchor.current, performance.now()) || now }
  return {
    now, awaitingResume: frame.resumedAt !== null,
    remaining: (clock: LiveClock | null | undefined) => clock ? clockRemaining(clock, Date.parse(clock.serverTime), currentTime()) : 0,
    timestamp: () => {
      lastCommand.current = Math.max(Math.floor(currentTime()), lastCommand.current + 1)
      return new Date(lastCommand.current).toISOString()
    },
  }
}
