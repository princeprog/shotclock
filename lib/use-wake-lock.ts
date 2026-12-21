'use client'
import { useEffect } from 'react'

type PageVisibility = {
  readonly hidden: boolean
  addEventListener(type: 'visibilitychange', listener: () => void): void
  removeEventListener(type: 'visibilitychange', listener: () => void): void
}
type ScreenLock = { readonly released: boolean; release(): Promise<void> }
type ScreenLocks = { request(type: 'screen'): Promise<ScreenLock> }

// Holds a screen wake lock until the returned function is called. The browser drops the lock whenever the
// page is hidden, so it is requested again each time the page becomes visible.
export function holdWakeLock(page: PageVisibility, locks: ScreenLocks | undefined): () => void {
  if (!locks) return () => {}
  let lock: ScreenLock | undefined
  let pending = false
  let closed = false
  async function acquire() {
    if (closed || pending || page.hidden || (lock && !lock.released)) return
    pending = true
    try {
      const next = await locks!.request('screen')
      if (closed) await next.release()
      else lock = next
    } catch {
      // Unsupported, refused or in battery saver: the device's own screen timeout applies.
    } finally {
      pending = false
    }
  }
  void acquire()
  page.addEventListener('visibilitychange', acquire)
  return () => {
    closed = true
    page.removeEventListener('visibilitychange', acquire)
    void lock?.release().catch(() => {})
  }
}

// Keeps the screen on while `active`, so an official's phone does not lock mid-game and stop sending plays,
// clock check-ins and horns.
export function useWakeLock(active: boolean) {
  useEffect(() => (active ? holdWakeLock(document, navigator.wakeLock) : undefined), [active])
}
