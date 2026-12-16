/** Keep the response at its reading position while the sidebar changes page width. */
export function keepResponseInView() {
  const sidebar = document.querySelector<HTMLElement>('aside[aria-label="Sidebar"]')
  if (!sidebar) return

  let observer: ResizeObserver | undefined
  const stop = () => observer?.disconnect()
  const start = (event: TransitionEvent) => {
    if (event.target !== sidebar || event.propertyName !== 'width') return
    stop()
    const headerBottom = document.querySelector('.developer-sticky-header')?.getBoundingClientRect().bottom ?? 0
    const response = Array.from(document.querySelectorAll<HTMLElement>(
      '.api-console-engine .live-responses-table .highlight-code > pre',
    )).find((element) => {
      const bounds = element.getBoundingClientRect()
      return bounds.bottom > headerBottom && bounds.top < window.innerHeight
    })
    if (!response) return

    const readingTop = response.getBoundingClientRect().top
    observer = new ResizeObserver(() => {
      if (!response.isConnected) return stop()
      const delta = response.getBoundingClientRect().top - readingTop
      if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: 'instant' })
    })
    observer.observe(sidebar)
  }
  const finish = (event: TransitionEvent) => {
    if (event.target === sidebar && event.propertyName === 'width') stop()
  }
  sidebar.addEventListener('transitionrun', start)
  sidebar.addEventListener('transitionend', finish)
  sidebar.addEventListener('transitioncancel', finish)
  const interrupts = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
  for (const type of interrupts) window.addEventListener(type, stop, { passive: true, capture: true })
  return () => {
    stop()
    sidebar.removeEventListener('transitionrun', start)
    sidebar.removeEventListener('transitionend', finish)
    sidebar.removeEventListener('transitioncancel', finish)
    for (const type of interrupts) window.removeEventListener(type, stop, true)
  }
}
