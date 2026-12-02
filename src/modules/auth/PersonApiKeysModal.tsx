import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, KeyRound, X } from 'lucide-react'
import { apiRequest } from '../../api/finopsApi'
import type { AccessUser } from './AccessUserDetailPage'

type PersonKey = { id: string; name: string; status: string; scopes: { client_name: string | null; environment: string | null }[] }

function entityDetails(scopes: PersonKey['scopes']) {
  return [...new Set(scopes.map((scope) => `${scope.client_name || 'All entities'}${scope.environment ? ` · ${scope.environment === 'prod' ? 'Production' : 'Sandbox'}` : ''}`))]
}

function EntitySummary({ scopes, keyName, open, onToggle, onClose }: { scopes: PersonKey['scopes']; keyName: string; open: boolean; onToggle: () => void; onClose: () => void }) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLSpanElement>(null)
  const entities = [...new Set(scopes.map((scope) => scope.client_name || 'All entities'))]
  const details = entityDetails(scopes)
  useLayoutEffect(() => {
    if (!open || !panel.current || !trigger.current) return
    const popover = panel.current
    popover.showPopover?.()
    const position = () => {
      const bounds = trigger.current?.getBoundingClientRect()
      if (!bounds) return
      const width = Math.min(360, window.innerWidth - 16)
      popover.style.width = `${width}px`
      const height = popover.getBoundingClientRect().height
      const left = bounds.right + width + 8 <= window.innerWidth - 8 ? bounds.right + 8 : bounds.left - width - 8
      popover.style.left = `${Math.max(8, Math.min(left, window.innerWidth - width - 8))}px`
      popover.style.top = `${Math.max(8, Math.min(bounds.top, window.innerHeight - height - 8))}px`
    }
    position()
    const dismiss = (event: PointerEvent) => {
      if (!popover.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) onClose()
    }
    const scroll = (event: Event) => { if (!popover.contains(event.target as Node)) onClose() }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); onClose(); trigger.current?.focus() }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('scroll', scroll, true)
    document.addEventListener('keydown', escape, true)
    window.addEventListener('resize', position)
    return () => {
      popover.hidePopover?.()
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('scroll', scroll, true)
      document.removeEventListener('keydown', escape, true)
      window.removeEventListener('resize', position)
    }
  }, [open, onClose])
  if (!entities.length) return <span className="truncate text-xs text-slate-500">No entity access</span>
  if (scopes.every((scope) => !scope.client_name)) return <span className="truncate text-xs text-slate-500">All entities</span>
  if (entities.length <= 3) return <span className="truncate text-xs text-slate-500" title={details.join(', ')}>{entities.join(', ')}</span>
  return <span className="inline-flex max-w-full min-w-0 items-center gap-1 text-xs text-slate-500">
    <span className="min-w-0 truncate">{entities.slice(0, 3).join(', ')}…</span>
    <button ref={trigger} type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={onToggle} className={`inline !min-h-0 shrink-0 rounded-sm bg-transparent p-0 text-xs font-medium underline decoration-current underline-offset-2 transition-colors hover:bg-transparent hover:text-hq-teal focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal ${open ? 'text-hq-teal' : 'text-slate-600'}`}>+{entities.length - 3} more</button>
    {open && <span ref={panel} id={id} role="group" aria-label={`Entities for ${keyName}`} popover="manual" className="fixed m-0 block overflow-hidden rounded-xl border border-slate-200 bg-white p-0 text-left text-slate-900 shadow-xl">
      <span className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-3 py-2"><span className="min-w-0 truncate text-xs font-semibold text-slate-700" title={keyName}>Entities for {keyName}</span><span className="shrink-0 rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700">{entities.length}</span></span>
      <span className="block max-h-60 divide-y divide-slate-100 overflow-y-auto overscroll-contain px-3" role="list" aria-label={`All entities for ${keyName}`}>{details.map((detail) => <span key={detail} role="listitem" className="block break-words py-1.5 text-xs leading-5 text-slate-700">{detail}</span>)}</span>
    </span>}
  </span>
}

export function PersonApiKeysModal({ user, onClose }: { user: AccessUser; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const titleId = useId()
  const [keys, setKeys] = useState<PersonKey[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [openEntityKey, setOpenEntityKey] = useState<string | null>(null)
  const closeEntityList = useCallback(() => setOpenEntityKey(null), [])
  const statuses = [...new Set(keys?.map((key) => key.status) || [])].sort((a, b) => {
    const rank = (status: string) => ({ active: 0, suspended: 1, expired: 2, revoked: 4 }[status] ?? 3)
    return rank(a) - rank(b) || a.localeCompare(b)
  })
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else dialog.setAttribute('open', '')
    titleRef.current?.focus()
    return () => {
      if (typeof dialog.close === 'function' && dialog.open) dialog.close()
      if (previousFocus?.isConnected) previousFocus.focus()
    }
  }, [])
  useEffect(() => {
    let active = true
    void apiRequest<PersonKey[]>(`/access/users/${encodeURIComponent(user.id)}/keys`)
      .then((result) => { if (active) setKeys(result) })
      .catch((err: unknown) => { if (active) setError(err instanceof Error ? err.message : 'Could not load API keys.') })
    return () => { active = false }
  }, [user.id])
  return <dialog ref={dialogRef} aria-modal="true" aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); onClose() }} onClick={(event) => {
    if (event.target !== event.currentTarget) return
    const bounds = event.currentTarget.getBoundingClientRect()
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose()
  }} className="access-view fixed left-1/2 top-1/2 m-0 max-h-[85vh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50">
    <div className="flex max-h-[calc(85vh-2px)] flex-col">
      <header className="z-10 flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 bg-white px-6 py-5">
        <div className="min-w-0"><h2 ref={titleRef} tabIndex={-1} id={titleId} className="key-modal-title text-xl font-semibold">API keys</h2><p className="mt-2 break-words text-sm font-medium">{user.display_name || user.email}</p>{user.display_name && <p className="mt-1 break-all text-xs text-slate-500">{user.email}</p>}</div>
        <button type="button" aria-label="Close API keys" onClick={onClose} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-slate-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal"><X aria-hidden="true" className="h-4 w-4" /></button>
      </header>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">{error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : keys === null ? <p role="status" className="text-sm text-slate-500">Loading API keys…</p> : !keys.length ? <p className="text-sm text-slate-600">This person has no API keys.</p> : <div className="space-y-2">{statuses.map((status) => {
        const group = keys.filter((key) => key.status === status)
        const label = status.charAt(0).toUpperCase() + status.slice(1)
        const isExpanded = expanded[status] ?? false
        return <section key={status} aria-label={`${label} API keys`} className="overflow-hidden rounded-lg border border-slate-200">
          <button type="button" aria-expanded={isExpanded} onClick={() => { closeEntityList(); setExpanded((current) => ({ ...current, [status]: !isExpanded })) }} className="flex w-full items-center justify-between gap-3 bg-slate-50 px-4 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-hq-teal">
            <span className="flex items-center gap-2"><ChevronDown aria-hidden="true" className={`h-4 w-4 text-slate-500 transition-transform ${isExpanded ? '' : '-rotate-90'}`} /><span className="text-xs font-semibold uppercase tracking-wide text-slate-700">{label}</span></span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${status === 'active' ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>{group.length}</span>
          </button>
          {isExpanded && <ul className="divide-y divide-slate-100 border-t border-slate-200">{group.map((key) => <li key={key.id} className="flex min-h-12 min-w-0 items-center gap-2.5 px-4 py-2">
            <KeyRound aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900" title={key.name}>{key.name}</span>
            <span className="flex min-w-0 max-w-[52%] justify-end text-right"><EntitySummary scopes={key.scopes} keyName={key.name} open={openEntityKey === key.id} onToggle={() => setOpenEntityKey((current) => current === key.id ? null : key.id)} onClose={closeEntityList} /></span>
          </li>)}</ul>}
        </section>
      })}</div>}</div>
    </div>
  </dialog>
}
