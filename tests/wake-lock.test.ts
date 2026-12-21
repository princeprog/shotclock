import { test } from 'node:test'
import assert from 'node:assert/strict'
import { holdWakeLock } from '../lib/use-wake-lock.ts'

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

function page(hidden = false) {
  const listeners = new Set<() => void>()
  return {
    hidden,
    listeners,
    addEventListener: (_type: 'visibilitychange', listener: () => void) => { listeners.add(listener) },
    removeEventListener: (_type: 'visibilitychange', listener: () => void) => { listeners.delete(listener) },
    show(hidden: boolean) { this.hidden = hidden; for (const listener of listeners) listener() },
  }
}

function screenLocks({ refuse = false, delay = 0 } = {}) {
  const granted: Array<{ released: boolean; release(): Promise<void> }> = []
  return {
    granted,
    async request() {
      await new Promise((resolve) => setTimeout(resolve, delay))
      if (refuse) throw new DOMException('Battery saver', 'NotAllowedError')
      const sentinel = { released: false, async release() { sentinel.released = true } }
      granted.push(sentinel)
      return sentinel
    },
  }
}

test('keeps the screen awake, asks again when the page returns and releases on stop', async () => {
  const visibility = page()
  const locks = screenLocks()
  const stop = holdWakeLock(visibility, locks)
  await settle()
  assert.equal(locks.granted.length, 1)
  // The browser drops the lock while the page is hidden.
  locks.granted[0].released = true
  visibility.show(true)
  await settle()
  assert.equal(locks.granted.length, 1)
  visibility.show(false)
  await settle()
  assert.equal(locks.granted.length, 2)
  // A visibility change while the lock is still held asks for nothing new.
  visibility.show(false)
  await settle()
  assert.equal(locks.granted.length, 2)
  stop()
  await settle()
  assert.equal(locks.granted[1].released, true)
  assert.equal(visibility.listeners.size, 0)
})

test('waits for a visible page and releases a lock granted after stopping', async () => {
  const visibility = page(true)
  const locks = screenLocks({ delay: 5 })
  const stop = holdWakeLock(visibility, locks)
  await settle()
  assert.equal(locks.granted.length, 0)
  visibility.show(false)
  stop()
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(locks.granted.length, 1)
  assert.equal(locks.granted[0].released, true)
})

test('carries on without a lock when the browser has none or refuses one', async () => {
  holdWakeLock(page(), undefined)()
  const stop = holdWakeLock(page(), screenLocks({ refuse: true }))
  await settle()
  stop()
})
