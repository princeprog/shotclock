'use client'

import { useEffect, type RefObject } from 'react'

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
const isField = (node: EventTarget | null): node is Field =>
  node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement

// Mirrors the browser's :user-invalid state in ARIA so screen readers hear an error when it appears on
// screen, not on first focus. A field names its message with data-error. The message is linked through
// aria-describedby only while shown, and one polite live region announces errors when a field is left.
export function useUserInvalid(form: RefObject<HTMLFormElement | null>, announcer: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = form.current
    if (!root) return
    const flagged = new WeakSet<Field>()
    const announced = new WeakSet<Field>()
    let timer: number | undefined
    let speaking: Field | undefined
    const link = (field: Field, shown: boolean) => {
      const id = field.dataset.error
      if (!id) return
      const ids = (field.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((item) => item && item !== id)
      if (shown) ids.push(id)
      if (ids.length) field.setAttribute('aria-describedby', ids.join(' '))
      else field.removeAttribute('aria-describedby')
    }
    const speak = (field: Field) => {
      const message = field.dataset.error ? root.ownerDocument.getElementById(field.dataset.error)?.textContent?.trim() : ''
      if (!message || !announcer.current) return
      const label = field.labels?.[0]?.textContent?.replace(/\*/g, '').trim() ?? field.closest('fieldset')?.querySelector('legend')?.textContent?.replace(/\*/g, '').trim()
      window.clearTimeout(timer)
      announcer.current.textContent = ''
      speaking = field
      // Wait until the screen reader has announced the next focused field.
      timer = window.setTimeout(() => { if (announcer.current) announcer.current.textContent = (label ? label + ': ' : '') + message }, 500)
    }
    const sync = (field: Field, announce = false) => {
      if (field.matches(':user-invalid')) {
        if (announce && !announced.has(field)) {
          speak(field)
          announced.add(field)
        }
        field.setAttribute('aria-invalid', 'true')
        link(field, true)
        flagged.add(field)
      } else if (flagged.has(field) || field.getAttribute('aria-invalid') !== 'true') {
        field.setAttribute('aria-invalid', 'false')
        link(field, false)
        flagged.delete(field)
        announced.delete(field)
        if (speaking === field && announcer.current) {
          window.clearTimeout(timer)
          announcer.current.textContent = ''
        }
      }
    }
    // Choosing one radio button changes the validity of the whole group.
    const group = (field: Field) =>
      field instanceof HTMLInputElement && field.type === 'radio' && field.name
        ? Array.from(root.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(field.name)}"]`))
        : [field]
    const fields = () => Array.from(root.querySelectorAll<Field>('input, textarea, select'))
    const onBlur = (event: Event) => { if (isField(event.target)) sync(event.target, true) }
    const onInput = (event: Event) => { if (isField(event.target) && event.target.hasAttribute('aria-invalid')) sync(event.target) }
    const onChange = (event: Event) => { if (isField(event.target)) group(event.target).forEach((field) => sync(field, field === event.target)) }
    const onInvalid = (event: Event) => {
      if (!isField(event.target)) return
      announced.add(event.target)
      sync(event.target)
    }
    const onReset = () => window.setTimeout(() => fields().forEach((field) => sync(field)))
    // Fields added later, such as the impact choices, start unflagged too.
    const observer = new MutationObserver(() => fields().forEach((field) => { if (!field.hasAttribute('aria-invalid')) sync(field) }))
    fields().forEach((field) => sync(field))
    observer.observe(root, { childList: true, subtree: true })
    root.addEventListener('blur', onBlur, true)
    root.addEventListener('input', onInput)
    root.addEventListener('change', onChange, true)
    root.addEventListener('invalid', onInvalid, true)
    root.addEventListener('reset', onReset, true)
    return () => {
      window.clearTimeout(timer)
      observer.disconnect()
      root.removeEventListener('blur', onBlur, true)
      root.removeEventListener('input', onInput)
      root.removeEventListener('change', onChange, true)
      root.removeEventListener('invalid', onInvalid, true)
      root.removeEventListener('reset', onReset, true)
    }
  }, [form, announcer])
}
