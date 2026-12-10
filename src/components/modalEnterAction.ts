import type { KeyboardEvent } from 'react'

/** Activate a modal's enabled primary action without overriding native control keys. */
export function modalEnterAction(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== 'Enter' || event.defaultPrevented || event.repeat || event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const target = event.target
  if (!(target instanceof HTMLElement)) return
  if (target.closest('dialog, [role="dialog"], [role="alertdialog"]') !== event.currentTarget) return
  const primary = event.currentTarget.querySelector<HTMLButtonElement>('[data-modal-primary]')
  if (!primary || primary.disabled) return
  const choice = target.closest<HTMLButtonElement>('button[data-modal-enter-advance][aria-pressed="true"]')
  if (!choice && target.closest('button, a, select, textarea, [contenteditable="true"], [role="listbox"], [role="option"], [role="menu"], [role="menuitem"]')) return
  if (target instanceof HTMLInputElement && target.form) return
  event.preventDefault()
  primary.click()
}
