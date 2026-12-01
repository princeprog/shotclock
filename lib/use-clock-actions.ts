'use client'

import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import { appendClockAction, type ClockAction } from '@/lib/clock-actions'
import type { LiveState, OutboxItem } from '@/lib/live-scoring'

export function useClockActions(saved: LiveState | undefined, device: string, setOutbox: Dispatch<SetStateAction<OutboxItem[]>>, timestamp: () => string) {
  const readTimestamp = useRef(timestamp)
  useEffect(() => { readTimestamp.current = timestamp }, [timestamp])
  return useCallback((action: ClockAction) => {
    const at = readTimestamp.current()
    setOutbox((queue) => appendClockAction(saved, queue, device, action, at))
  }, [saved, device, setOutbox])
}
