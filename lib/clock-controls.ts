// Leave typing, native controls, overlays and assistive/browser shortcuts alone.
export function isGameClockShortcut(event: KeyboardEvent) {
  if (event.code !== 'Space' || event.repeat || event.defaultPrevented || event.isComposing ||
    event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false
  return !event.composedPath().some((node) => node instanceof Element && node.closest(
    'input, textarea, select, button, a, summary, [contenteditable], [role="button"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-slot="popover-content"]',
  ))
}
