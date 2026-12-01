// Leave typing, native controls, overlays and assistive/browser shortcuts alone.
function isGameClockShortcut(event: KeyboardEvent) {
  if (event.code !== 'Space' || event.defaultPrevented || event.isComposing ||
    event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false
  return !event.composedPath().some((node) => node instanceof Element && node.closest(
    'input, textarea, select, button, a, summary, [contenteditable], [role="button"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-slot="popover-content"]',
  ))
}

export function handleGameClockShortcut(event: KeyboardEvent, toggle: () => void) {
  if (!isGameClockShortcut(event)) return
  // Consume repeated Space presses too, so holding the shortcut cannot scroll away.
  event.preventDefault()
  if (!event.repeat) toggle()
}

export function parseClockSeconds(value: string, maxMs: number): number | null {
  if (!/^\d+(?:\.\d)?$/.test(value)) return null
  const ms = Math.round(Number(value) * 1000)
  return Number.isSafeInteger(ms) && ms <= maxMs ? ms : null
}

export function parseGameClock(minutes: string, seconds: string, maxMs: number): number | null {
  if (!/^\d+$/.test(minutes)) return null
  const secondsMs = parseClockSeconds(seconds, 59900)
  if (secondsMs === null) return null
  const total = Number(minutes) * 60000 + secondsMs
  return Number.isSafeInteger(total) && total <= maxMs ? total : null
}

export function nudgeClock(remainingMs: number, deltaMs: number, maxMs: number) {
  return Math.max(0, Math.min(maxMs, remainingMs + deltaMs))
}
