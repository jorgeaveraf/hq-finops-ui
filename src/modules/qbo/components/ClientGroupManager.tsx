import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight, Check, MoreHorizontal, Trash2, X } from 'lucide-react'
import { FilterDropdown } from '../../../components/FilterDropdown'
import { modalEnterAction } from '../../../components/modalEnterAction'
import { deleteClientGroup, describeGatewayError, getClientGroupImpact, moveClientGroup } from '../api/qboGatewayClient'
import type { ClientGroupImpact } from '../api/qboGatewayClient'
import { formatEntityName } from '../utils'

type Props = {
  group: string
  label: string
  entityCount: number
  canDelete: boolean
  destinations: { key: string; label: string }[]
  onComplete: (message: string, keepDialogOpen?: boolean) => Promise<void>
}

type Action = 'move' | 'delete'

const groupError = (cause: unknown, action: Action, destinationLabel?: string) => {
  const status = cause instanceof Error && 'status' in cause ? cause.status : null
  if (status === 403) return action === 'move'
    ? 'To move an entity, you need Admin access, Manage entities, Read access to the selected entity, and access to an entity in the destination client.'
    : 'To delete this client, you need Admin access, Manage entities, and Read access to every entity in this client.'
  if (status === 409 && action === 'move' && cause instanceof Error && /same name and environment/i.test(cause.message))
    return `An entity with the same name already exists in ${destinationLabel || 'the destination client'} for that environment. Choose another client or rename the entity.`
  return describeGatewayError(cause, 'Unable to complete this change.')
}

export function ClientGroupManager({ group, label, entityCount, canDelete, destinations, onComplete }: Props) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 })
  const [open, setOpen] = useState(false)
  const [impact, setImpact] = useState<ClientGroupImpact | null>(null)
  const [action, setAction] = useState<Action | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [destination, setDestination] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [returnToDelete, setReturnToDelete] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirmAbandon, setConfirmAbandon] = useState(false)
  const [hasMoved, setHasMoved] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const submitRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()

  useEffect(() => {
    if (!menuOpen) return
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node) && !triggerRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setMenuOpen(false); triggerRef.current?.focus() }
    }
    const closeOnScroll = () => setMenuOpen(false)
    document.addEventListener('pointerdown', closeOnOutsidePointer)
    document.addEventListener('keydown', closeOnEscape)
    window.addEventListener('scroll', closeOnScroll, true)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer)
      document.removeEventListener('keydown', closeOnEscape)
      window.removeEventListener('scroll', closeOnScroll, true)
    }
  }, [menuOpen])

  useEffect(() => {
    if (!open) return
    const dialog = dialogRef.current
    const previousFocus = triggerRef.current
    if (typeof dialog?.showModal === 'function') dialog.showModal()
    else dialog?.setAttribute('open', '')
    titleRef.current?.focus()
    return () => {
      if (typeof dialog?.close === 'function' && dialog.open) dialog.close()
      else dialog?.removeAttribute('open')
      previousFocus?.focus()
    }
  }, [open])

  useEffect(() => {
    if (confirmAbandon) titleRef.current?.focus()
  }, [confirmAbandon])

  const loadImpact = async (forAction: Action = action ?? 'delete') => {
    setError(null)
    setImpact(null)
    try {
      setImpact(await getClientGroupImpact(group))
    } catch (cause) {
      setError(groupError(cause, forAction))
    }
  }

  const show = (next: Action) => {
    setMenuOpen(false)
    setAction(next)
    setSelectedIds([])
    setDestination('')
    setConfirmation('')
    setReturnToDelete(false)
    setNotice(null)
    setConfirmAbandon(false)
    setHasMoved(false)
    setOpen(true)
    void loadImpact(next)
  }

  const switchToMove = () => {
    setReturnToDelete(true)
    setAction('move')
    setSelectedIds([])
    setDestination('')
    setConfirmation('')
    setError(null)
    setNotice(null)
  }

  const requestClose = () => {
    if (busy) return
    if (selectedIds.length || destination || confirmation.trim() || hasMoved) setConfirmAbandon(true)
    else setOpen(false)
  }

  const backToDelete = () => {
    setAction('delete')
    setSelectedIds([])
    setDestination('')
    setError(null)
    window.setTimeout(() => titleRef.current?.focus(), 0)
  }

  const toggleMenu = () => {
    if (menuOpen) { setMenuOpen(false); return }
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) return
    setMenuPosition({ top: rect.bottom + 6 + 108 > window.innerHeight ? rect.top - 108 : rect.bottom + 6, left: Math.max(8, Math.min(rect.right - 208, window.innerWidth - 216)) })
    setMenuOpen(true)
  }

  const toggleEntity = (id: string) => {
    setSelectedIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id])
    setConfirmation('')
  }

  const submit = async () => {
    if (!impact || !action || busy || (action === 'move' && selectedIds.length === 0)) return
    setBusy(true)
    setError(null)
    const expectedIds = impact.entities.map((entity) => entity.id)
    try {
      if (action === 'move') {
        await moveClientGroup(group, destination, expectedIds, selectedIds)
        setHasMoved(true)
        const message = `${selectedIds.length} ${selectedIds.length === 1 ? 'entity moved' : 'entities moved'} to ${destinations.find((item) => item.key === destination)?.label || destination}.`
        await onComplete(message, returnToDelete)
        if (returnToDelete) {
          setAction('delete')
          setSelectedIds([])
          setDestination('')
          setConfirmation('')
          setNotice(message)
          await loadImpact('delete')
        } else {
          setOpen(false)
        }
      } else {
        await deleteClientGroup(group, expectedIds, expectedIds)
        await onComplete(expectedIds.length ? `Client ${label} and its ${expectedIds.length} ${expectedIds.length === 1 ? 'entity' : 'entities'} deleted.` : `Client ${label} deleted.`)
        setOpen(false)
      }
    } catch (cause) {
      const message = groupError(cause, action, destinations.find((item) => item.key === destination)?.label)
      await loadImpact()
      setError(message)
      setSelectedIds([])
      setConfirmation('')
    } finally {
      setBusy(false)
    }
  }

  const count = impact?.entities.length ?? 0
  const allSelected = count > 0 && selectedIds.length === count
  const canSubmit = Boolean(impact) && (action === 'move' ? selectedIds.length > 0 && Boolean(destination) : confirmation === label)

  const selection = impact && <div>
    <div className="flex items-center justify-between gap-3 pb-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Entities · {selectedIds.length} of {count} selected</span>
      <button type="button" aria-pressed={allSelected} onClick={() => { setSelectedIds(allSelected ? [] : impact.entities.map((entity) => entity.id)); setConfirmation('') }} className="text-sm font-semibold text-hq-teal hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal">{allSelected ? 'Clear selection' : 'Select all'}</button>
    </div>
    <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto overscroll-contain border-y border-slate-200">
      {impact.entities.map((entity) => {
        const selected = selectedIds.includes(entity.id)
        return <li key={entity.id}><button type="button" aria-label={`Select ${entity.display_name || formatEntityName(entity.name)}`} aria-pressed={selected} onClick={() => toggleEntity(entity.id)} className={`flex min-h-10 w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-hq-teal ${selected ? 'bg-hq-teal/5 text-hq-teal' : 'text-slate-800 hover:bg-slate-50 hover:text-hq-teal'}`}>
          <span className="min-w-0 flex-1 truncate font-medium">{entity.display_name || formatEntityName(entity.name)}</span>
          {entity.connection_state === 'connected' && <span className={`shrink-0 text-xs ${selected ? 'text-hq-teal' : 'text-slate-500'}`}>Connected</span>}
          <span className="flex h-4 w-4 shrink-0 items-center justify-center">{selected && <Check aria-hidden="true" className="h-4 w-4 text-hq-teal" />}</span>
        </button></li>
      })}
    </ul>
  </div>

  return <>
    <button ref={triggerRef} type="button" aria-label={`Client actions for ${label}`} aria-haspopup="menu" aria-expanded={menuOpen} onClick={toggleMenu} className={`shrink-0 rounded-lg p-2 transition-colors hover:bg-slate-100 hover:text-hq-teal focus-visible:text-hq-teal focus-visible:outline focus-visible:outline-2 focus-visible:outline-hq-teal ${menuOpen ? 'text-hq-teal' : 'text-slate-500'}`}>
      <MoreHorizontal aria-hidden="true" className="h-5 w-5" />
    </button>
    {menuOpen && createPortal(<div ref={menuRef} role="menu" aria-label={`Actions for ${label}`} onKeyDown={(event) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      event.preventDefault()
      const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])
      const index = items.indexOf(document.activeElement as HTMLButtonElement)
      items[(index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus()
    }} style={{ top: menuPosition.top, left: menuPosition.left }} className="fixed z-50 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
      {entityCount > 0 && destinations.length > 0 && <button type="button" role="menuitem" onClick={() => show('move')} className="flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-slate-800 hover:bg-hq-teal/5 hover:text-hq-teal focus-visible:outline focus-visible:outline-2 focus-visible:outline-hq-teal"><ArrowRight aria-hidden="true" className="h-4 w-4 text-hq-teal" />Move entities</button>}
      {canDelete && <button type="button" role="menuitem" onClick={() => show('delete')} className="flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-slate-800 hover:bg-rose-50 hover:text-rose-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"><Trash2 aria-hidden="true" className="h-4 w-4 text-rose-600" />Delete client</button>}
    </div>, document.body)}
    {open && <dialog ref={dialogRef} aria-modal="true" aria-labelledby={titleId} onKeyDown={modalEnterAction} onCancel={(event) => { event.preventDefault(); if (confirmAbandon) setConfirmAbandon(false); else requestClose() }} onClick={(event) => { if (event.target === event.currentTarget) requestClose() }} className="fixed left-1/2 top-1/2 m-0 max-h-[90vh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/50 backdrop:backdrop-blur-sm">
      {confirmAbandon ? <div className="p-6">
        <h2 id={titleId} ref={titleRef} tabIndex={-1} className="text-lg font-semibold outline-none">Abandon this process?</h2>
        <p className="mt-3 text-sm leading-6 text-slate-600">{hasMoved ? 'The entities already moved will stay with their new client. The remaining client will not be deleted.' : 'Your selections will be discarded. No entities will be moved and the client will not be deleted.'}</p>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={() => { setConfirmAbandon(false); window.setTimeout(() => titleRef.current?.focus(), 0) }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Keep working</button>
          <button data-modal-primary type="button" onClick={() => setOpen(false)} className="rounded-lg bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700">Abandon process</button>
        </div>
      </div> : <>
      <div className="flex items-start justify-between gap-4 px-6 pb-4 pt-6">
        <div className="min-w-0"><h2 id={titleId} ref={titleRef} tabIndex={-1} className="text-lg font-semibold outline-none">{action === 'move' ? 'Move entities' : 'Delete client'}</h2><p className="mt-1 text-sm text-slate-600">{action === 'move' ? `From ${label}` : label}</p></div>
        <button type="button" aria-label="Close" disabled={busy} onClick={requestClose} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"><X aria-hidden="true" className="h-5 w-5" /></button>
      </div>
      <div className="space-y-5 px-6 pb-6">
        {notice && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice} Continue with the remaining client.</p>}
        {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
        {!impact && !error && <p role="status" className="text-sm text-slate-600">Loading client impact…</p>}
        {impact && <>
          {action === 'move' && <section aria-label="Move entities" className="space-y-5">
              {count === 0 ? <p className="text-sm text-slate-600">This client has no entities to move.</p> : destinations.length === 0 ? <p className="text-sm text-slate-600">Create another client before moving entities.</p> : <>
                {selection}
                <FilterDropdown label="Destination client" placeholder="Choose a client" value={destination} onChange={(value) => { setDestination(value); if (selectedIds.length) window.setTimeout(() => submitRef.current?.focus(), 0) }} options={destinations.map((item) => ({ value: item.key, label: item.label }))} inlineMenu />
              </>}
          </section>}
          {action === 'delete' && <section aria-label="Delete client" className="space-y-5">
              <p className="text-sm leading-6 text-slate-700">{count > 0 ? `This permanently deletes ${label} and all ${count} associated ${count === 1 ? 'entity' : 'entities'}, including their QuickBooks connections and access.` : `This permanently deletes ${label}. This client has no entities.`}</p>
              {count > 0 && destinations.length > 0 && <button type="button" onClick={switchToMove} className="inline-flex items-center gap-2 text-sm font-semibold text-hq-teal hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal"><ArrowRight aria-hidden="true" className="h-4 w-4" />Move some or all entities instead</button>}
              <div><label htmlFor={`${titleId}-confirm`} className="mb-1.5 block text-sm font-medium">Type <strong>{label}</strong> to confirm</label><input id={`${titleId}-confirm`} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} onPaste={(event) => event.preventDefault()} onDrop={(event) => event.preventDefault()} onCopy={(event) => event.preventDefault()} onCut={(event) => event.preventDefault()} disabled={busy} autoComplete="off" autoCapitalize="off" spellCheck={false} className="input-base w-full" /></div>
          </section>}
        </>}
      </div>
      <div data-dialog-footer className="flex flex-col items-stretch gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 text-xs leading-5 text-slate-600">{action === 'delete' ? 'This cannot be undone.' : allSelected ? 'This client will remain empty. Connections and access move with the entities.' : 'Connections and access move with selected entities.'}</p>
        <div className="flex shrink-0 items-center justify-end gap-2">
          {action === 'move' && returnToDelete && <button type="button" aria-label="Back to delete client" disabled={busy} onClick={backToDelete} className="icon-first-action rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal disabled:opacity-50"><ArrowLeft aria-hidden="true" className="h-4 w-4" /><span className="icon-first-label">Back to delete client</span></button>}
          <button ref={submitRef} data-modal-primary type="button" aria-label={action === 'delete' ? 'Delete client and all entities' : `Move ${selectedIds.length} ${selectedIds.length === 1 ? 'entity' : 'entities'}`} onClick={() => void submit()} disabled={!canSubmit || busy} className={`icon-first-action shrink-0 rounded-lg px-3 text-sm font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${action === 'delete' ? 'bg-rose-600 hover:bg-rose-700 focus-visible:outline-rose-600' : 'bg-hq-teal hover:bg-hq-teal/90 focus-visible:outline-hq-teal'}`}>{action === 'delete' ? <Trash2 aria-hidden="true" className="h-4 w-4" /> : <Check aria-hidden="true" className="h-4 w-4" />}<span className="icon-first-label">{busy ? action === 'delete' ? 'Deleting…' : 'Moving…' : action === 'delete' ? 'Delete client' : `Move ${selectedIds.length} ${selectedIds.length === 1 ? 'entity' : 'entities'}`}</span></button>
        </div>
      </div>
      </>}
    </dialog>}
  </>
}
