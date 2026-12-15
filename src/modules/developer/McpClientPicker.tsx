import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'

type Client = { id: string; name: string }

export function McpClientPicker({ clients, value, onChange }: { clients: Client[]; value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const selected = clients.find((client) => client.id === value)

  useEffect(() => {
    if (!open) return
    const isInside = (target: EventTarget | null) => rootRef.current?.contains(target as Node) || menuRef.current?.contains(target as Node)
    const closeOutside = (event: PointerEvent) => {
      if (!isInside(event.target)) setOpen(false)
    }
    const closeOnBlur = (event: FocusEvent) => {
      if (!isInside(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOnBlur)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOnBlur)
    }
  }, [open])

  useLayoutEffect(() => {
    if (!open) return
    const positionMenu = () => {
      const trigger = triggerRef.current?.getBoundingClientRect()
      const menu = menuRef.current
      if (!trigger || !menu) return
      const wantedHeight = Math.min(280, clients.length * 36 + 8)
      const below = Math.max(0, innerHeight - trigger.bottom - 15)
      const above = Math.max(0, trigger.top - 15)
      const openAbove = below < wantedHeight && above > below
      const menuHeight = Math.min(wantedHeight, openAbove ? above : below)
      menu.style.left = `${trigger.left}px`
      menu.style.width = `${trigger.width}px`
      menu.style.maxHeight = `${menuHeight}px`
      menu.style.top = `${openAbove ? trigger.top - menuHeight - 5 : trigger.bottom + 5}px`
      menu.style.visibility = 'visible'
    }
    positionMenu()
    window.addEventListener('resize', positionMenu)
    document.addEventListener('scroll', positionMenu, true)
    return () => {
      window.removeEventListener('resize', positionMenu)
      document.removeEventListener('scroll', positionMenu, true)
    }
  }, [open, clients.length])

  const choose = (id: string) => {
    onChange(id)
    setOpen(false)
    triggerRef.current?.focus()
  }

  const openAndFocus = () => {
    setOpen(true)
    window.requestAnimationFrame(() => optionRefs.current[clients.findIndex((client) => client.id === value) >= 0
      ? clients.findIndex((client) => client.id === value) : 0]?.focus())
  }

  return <div ref={rootRef} className="mcp-connect-client-picker">
    <span id="mcp-client-label">LLM provider</span>
    <button ref={triggerRef} type="button" aria-labelledby="mcp-client-label mcp-client-value" aria-haspopup="listbox"
      aria-expanded={open} aria-controls={open ? 'mcp-client-options' : undefined}
      onClick={() => { if (open) setOpen(false); else openAndFocus() }} onKeyDown={(event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); openAndFocus() }
        if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false) }
      }}>
      <span id="mcp-client-value">{selected?.name || 'Select one'}</span>
      <ChevronDown size={16} aria-hidden="true" className={open ? 'rotate-180' : ''} />
    </button>
    {open && createPortal(<div ref={menuRef} id="mcp-client-options" role="listbox" aria-labelledby="mcp-client-label" className="mcp-connect-client-options" style={{ visibility: 'hidden' }}>
      {clients.map((client, index) => <button key={client.id} ref={(element) => { optionRefs.current[index] = element }}
        type="button" role="option" aria-selected={client.id === value} tabIndex={-1} onClick={() => choose(client.id)}
        onKeyDown={(event) => {
          if (event.key === 'Tab') {
            event.preventDefault()
            setOpen(false)
            const dialog = triggerRef.current?.closest('.mcp-connect-dialog')
            const focusable = [...(dialog?.querySelectorAll<HTMLElement>('button:not(:disabled),textarea,summary') || [])]
              .filter((element) => element.getClientRects().length > 0 && element.tabIndex >= 0)
            const triggerIndex = focusable.findIndex((element) => element === triggerRef.current)
            focusable[triggerIndex + (event.shiftKey ? -1 : 1)]?.focus()
          }
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); triggerRef.current?.focus() }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            optionRefs.current[(index + (event.key === 'ArrowDown' ? 1 : -1) + clients.length) % clients.length]?.focus()
          }
          if (event.key === 'Home' || event.key === 'End') {
            event.preventDefault(); optionRefs.current[event.key === 'Home' ? 0 : clients.length - 1]?.focus()
          }
        }}>
        <span>{client.name}</span>{client.id === value && <Check size={16} aria-hidden="true" />}
      </button>)}
    </div>, document.body)}
  </div>
}
