'use client'

import type { ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'

// Render only the requested report. Keep the organizer, including any private
// fields behind the dialog, out of the document sent to the printer.
export async function printReport(content: ReactNode, title: string, orientation: 'portrait' | 'landscape') {
  const frame = document.createElement('iframe')
  frame.title = title
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  Object.assign(frame.style, {
    position: 'fixed',
    left: '-200vw',
    top: '0',
    width: orientation === 'portrait' ? '190mm' : '259mm',
    height: '100vh',
    border: '0',
  })
  document.body.append(frame)
  const win = frame.contentWindow
  const doc = frame.contentDocument
  if (!win || !doc) {
    frame.remove()
    throw new Error('Printing is unavailable in this browser.')
  }
  const root = createRoot(doc.body)
  let timer: number | undefined
  function dispose() {
    window.clearTimeout(timer)
    if (!frame.isConnected) return
    root.unmount()
    frame.remove()
  }
  try {
    doc.title = title
    doc.documentElement.lang = document.documentElement.lang || 'en'
    doc.documentElement.className = document.documentElement.className.replace(/\bdark\b/g, '')
    doc.body.className = document.body.className
    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'), (node) => {
      const copy = node.cloneNode(true) as HTMLStyleElement | HTMLLinkElement
      const ready = new Promise<void>((resolve, reject) => {
        if (copy.tagName === 'STYLE') resolve()
        else {
          copy.onload = () => resolve()
          copy.onerror = () => reject(new Error('Unable to load the print layout. Reload and try again.'))
        }
      })
      doc.head.append(copy)
      return ready
    })
    const overrides = doc.createElement('style')
    overrides.textContent = `
      @page { size: ${orientation}; margin: 10mm; }
      html, body { margin:0!important; padding:0!important; overflow:visible!important;
        background:#fff!important; color:#111827!important; height:auto!important;
        color-scheme:light; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
      thead {display:table-header-group}
      tr {break-inside:avoid}
    `
    doc.head.append(overrides)
    flushSync(() => root.render(content))
    const layout = async () => {
      await Promise.all(styles)
      doc.body.getBoundingClientRect()
      await doc.fonts.ready
    }
    await Promise.race([
      layout(),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(
          () => reject(new Error('Loading the print layout timed out. Please try again.')),
          15000,
        )
      }),
    ])
    window.clearTimeout(timer)
    win.addEventListener('afterprint', () => window.setTimeout(dispose, 0), { once: true })
    timer = window.setTimeout(dispose, 120000)
    win.print()
  } catch (error) {
    dispose()
    throw error
  }
}
