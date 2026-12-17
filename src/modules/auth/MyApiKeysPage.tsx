import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { Check, ChevronDown, ChevronRight, Clock3, Copy, KeyRound, Plus, RotateCw, Settings2, ShieldAlert, Trash2, X } from 'lucide-react'
import { permissionName } from './accessLabels'
import { apiRequest } from '../../api/finopsApi'
import { useAuth } from './useAuth'
import { AccountNavigation } from './AccountNavigation'
import { KeyExpiryPicker, type ExpiryChoice } from './KeyExpiryPicker'
import { ConfirmDangerModal } from '../../components/ConfirmDangerModal'
import { modalEnterAction } from '../../components/modalEnterAction'
import { FilterDropdown } from '../../components/FilterDropdown'
import { InfoTooltip } from '../../components/InfoTooltip'
import { EntitySelectionToolbar } from './EntitySelectionToolbar'
import { EntityGroupControls, EntityGroupDisclosure } from './EntityGroupDisclosure'
import { disambiguatedEntityName, entityClientName, groupEntitiesByClient, matchesEntityOrClient } from './entityClientGroups'
import type { AccessGrant } from './AuthContext'
import type { QboClient } from '../qbo/api/qboGatewayClient'
import { getClientName } from '../qbo/utils'

type Key = {
  id: string; owner_user_id: string; name: string; secret_suffix: string | null
  purpose?: 'qbo' | 'entities' | 'legacy_mixed'
  status: string; created_at: string; expires_at: string | null; last_used_at: string | null
  revoked_at: string | null; replaces_key_id: string | null
}
type IssuedKey = Key & { secret: string }
type Policy = { active_limit: number; active_count: number; maximum_expiration_days: number }
type KeyGrant = AccessGrant & { api_key_id: string | null }
type GrantScope = Pick<AccessGrant, 'operation' | 'client_id' | 'environment'>
type Client = QboClient
type Pending = { kind: 'rotate' | 'revoke'; key: Key } | null

const administrative = new Set(['access.manage', 'keys.admin', 'activity.read'])
const isEntityGrant = (operation: string) => operation === 'client.read' || operation === 'qbo.entity.read' || operation === 'qbo.entity.edit' || operation === 'qbo.entity.delete'
const isScopedEntityGrant = (operation: string) => isEntityGrant(operation)
const grantKey = (grant: GrantScope) => `${grant.operation}|${grant.client_id ?? ''}|${grant.environment ?? ''}`
const uniqueGrants = <T extends GrantScope>(grants: T[]): T[] => {
  const seen = new Set<string>()
  return grants.filter((grant) => {
    const key = grantKey(grant)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
const dateLabel = (value: string | null) => value ? new Date(value).toLocaleDateString() : 'Never'
const keyState = (key: Key) => key.revoked_at || key.status === 'revoked' ? 'Revoked'
  : key.expires_at && new Date(key.expires_at).getTime() <= Date.now() ? 'Expired'
    : key.status === 'suspended' ? 'Suspended'
      : key.status !== 'active' ? 'Unavailable' : 'Active'
const daysUntil = (value: string) => Math.ceil((new Date(value).getTime() - Date.now()) / 86_400_000)
const errorText = (cause: unknown) => cause instanceof Error ? cause.message : 'Request failed'
const keyIdentity = (key: Key) => `${key.name}${key.secret_suffix ? ` (ending ${key.secret_suffix})` : ''}`
const keyPurposeLabel = (purpose: Key['purpose']) => purpose === 'qbo' ? 'QuickBooks data' : purpose === 'entities' ? 'QBO Gateway entities' : 'Legacy mixed'
const normalizedKeyName = (value: string) => value.trim().toLowerCase()
const duplicateKeyNameMessage = 'An active API key with this name already exists'
const keyScopeLabels = (operations: string[]) => {
  const choices = new Set(operations)
  const labels: string[] = []
  if (choices.has('qbo.entity.read')) labels.push(choices.has('qbo.entity.edit') ? 'Read · Edit' : 'Read')
  else if (choices.has('client.read')) labels.push(operations.some((operation) => operation.startsWith('qbo.') && operation !== 'qbo.entity.edit') ? 'Entity details' : 'Entity details only')
  if (choices.has('qbo.entity.edit') && !choices.has('qbo.entity.read')) labels.push('Edit (legacy; no Read)')
  if (choices.has('qbo.entity.delete')) labels.push('Delete')
  return [...labels, ...operations.filter((operation) => !isEntityGrant(operation)).map(permissionName)]
}

function KeyActionsMenu({ keyName, keySuffix, disabled, onReplace, onRevoke }: {
  keyName: string; keySuffix: string | null; disabled: boolean; onReplace: () => void; onRevoke: () => void
}) {
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const firstActionRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    firstActionRef.current?.focus()
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  const choose = (action: () => void) => {
    setOpen(false)
    triggerRef.current?.focus()
    action()
  }

  return <div ref={rootRef} className={`absolute right-4 top-1/2 -translate-y-1/2 sm:right-5 ${open ? 'z-20' : 'z-10'}`}>
    <button ref={triggerRef} type="button" aria-label={`Actions for ${keyName}${keySuffix ? `, ending ${keySuffix}` : ''}`} aria-expanded={open} aria-controls={menuId} disabled={disabled} onClick={() => setOpen((current) => !current)} className="icon-first-action rounded-lg border border-slate-200 px-2.5 text-sm font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal disabled:opacity-50"><Settings2 aria-hidden="true" size={16} /><span className="icon-first-label">Manage key</span></button>
    {open && <div id={menuId} className="absolute right-0 top-full mt-1.5 w-44 rounded-lg border border-slate-200 bg-white p-1 shadow-lg" aria-label={`Actions for ${keyName}${keySuffix ? `, ending ${keySuffix}` : ''}`}>
      <button ref={firstActionRef} type="button" onClick={() => choose(onReplace)} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none"><RotateCw aria-hidden="true" size={16} />Replace key</button>
      <button type="button" onClick={() => choose(onRevoke)} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-medium text-rose-700 hover:bg-rose-50 focus-visible:bg-rose-50 focus-visible:outline-none"><Trash2 aria-hidden="true" size={16} />Revoke access</button>
    </div>}
  </div>
}

function KeyCoverage({ names, allEntities, keyName, open, onToggle, onClose }: {
  names: string[]; allEntities: boolean; keyName: string; open: boolean; onToggle: () => void; onClose: () => void
}) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    if (!open || !trigger.current || !panel.current) return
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

  if (allEntities) return <span className="text-sm text-slate-600">All entities</span>
  if (!names.length) return <span className="text-sm text-amber-800">No access</span>
  if (names.length <= 3) return <span className="block truncate text-sm text-slate-600" title={names.join(', ')}>{names.join(', ')}</span>
  return <span className="flex min-w-0 items-baseline gap-1.5 text-sm text-slate-600">
    <span className="min-w-0 truncate" title={names.slice(0, 2).join(', ')}>{names.slice(0, 2).join(', ')}</span>
    <button ref={trigger} type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={onToggle} className={`inline !min-h-0 shrink-0 rounded-sm bg-transparent p-0 text-xs font-medium hover:bg-transparent hover:text-hq-teal focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal ${open ? 'text-hq-teal' : 'text-slate-600'}`}>+{names.length - 2} more</button>
    {open && <span ref={panel} id={id} role="group" aria-label={`Entities for ${keyName}`} popover="manual" className="fixed m-0 block overflow-hidden rounded-xl border border-slate-200 bg-white p-0 text-left text-slate-900 shadow-xl">
      <span className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-3 py-2"><span className="min-w-0 truncate text-xs font-semibold text-slate-700">Entities for {keyName}</span><span className="shrink-0 rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700">{names.length}</span></span>
      <span className="block max-h-60 divide-y divide-slate-100 overflow-y-auto overscroll-contain px-3" role="list" aria-label={`All entities for ${keyName}`}>{names.map((name) => <span key={name} role="listitem" className="block break-words py-1.5 text-xs leading-5 text-slate-700">{name}</span>)}</span>
    </span>}
  </span>
}

export function MyApiKeysPage() {
  const { access, kind } = useAuth()
  const [keys, setKeys] = useState<Key[]>([])
  const [policy, setPolicy] = useState<Policy | null>(null)
  const [grants, setGrants] = useState<Record<string, KeyGrant[]>>({})
  const [clients, setClients] = useState<Client[]>([])
  const [clientsLoading, setClientsLoading] = useState(false)
  const [clientLoadError, setClientLoadError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [issued, setIssued] = useState<IssuedKey | null>(null)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [createOpen, setCreateOpen] = useState(false)
  const createDialogRef = useRef<HTMLDialogElement>(null)
  const infoDialogRef = useRef<HTMLDialogElement>(null)
  const [infoOpen, setInfoOpen] = useState<'expiring' | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const previousInfoFocusRef = useRef<HTMLElement | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  const [purpose, setPurpose] = useState<'qbo' | 'entities' | null>(null)
  const [keyStep, setKeyStep] = useState<'purpose' | 'setup'>('purpose')
  const [serverNameConflict, setServerNameConflict] = useState(false)
  const [expiresOn, setExpiresOn] = useState('')
  const [expiryChoice, setExpiryChoice] = useState<ExpiryChoice>('never')
  const [selected, setSelected] = useState<string[]>([])
  const selectedScopeDraft = useRef<string[]>([])
  const allScopeDraft = useRef<string[] | null>(null)
  const [scopeMode, setScopeMode] = useState<'all' | 'selected'>('all')
  const [entitySearch, setEntitySearch] = useState('')
  const [showSelectedEntities, setShowSelectedEntities] = useState(false)
  const [collapsedEntityGroups, setCollapsedEntityGroups] = useState<Set<string>>(new Set())
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false)
  const [pending, setPending] = useState<Pending>(null)
  const [entityFilter, setEntityFilter] = useState('')
  const [activeExpanded, setActiveExpanded] = useState(true)
  const [expandedInactiveStates, setExpandedInactiveStates] = useState<Record<string, boolean>>({})
  const [openEntityKey, setOpenEntityKey] = useState<string | null>(null)

  useEffect(() => {
    const dialog = createDialogRef.current
    if (!dialog) return
    if (createOpen || issued) {
      if (!dialog.open) {
        previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
        if (typeof dialog.showModal === 'function') dialog.showModal()
        else dialog.setAttribute('open', '')
      }
      if (createOpen && !issued && keyStep === 'setup') nameRef.current?.focus()
    } else if (dialog.open) {
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
      setName('')
      setServerNameConflict(false)
      setExpiresOn('')
      setExpiryChoice('never')
      setPurpose(null)
      setSelected([])
      selectedScopeDraft.current = []
      allScopeDraft.current = null
      setScopeMode('all')
      setEntitySearch('')
      setShowSelectedEntities(false)
      setError(null)
      if (previousFocusRef.current?.isConnected) previousFocusRef.current.focus()
    }
  }, [createOpen, issued, keyStep])

  useEffect(() => {
    const dialog = infoDialogRef.current
    if (!dialog) return
    if (infoOpen && !dialog.open) {
      previousInfoFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      if (typeof dialog.showModal === 'function') dialog.showModal()
      else dialog.setAttribute('open', '')
    } else if (!infoOpen && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
      if (previousInfoFocusRef.current?.isConnected) previousInfoFocusRef.current.focus()
    }
  }, [infoOpen])

  const heldGrants = (access?.effective_grants ?? []).filter((grant) => !administrative.has(grant.operation) && grant.operation !== 'connection.connect')
  const superAdminGrants: GrantScope[] = access?.user.is_super_admin ? [
    { operation: 'qbo.entity.read', client_id: null, environment: null },
    { operation: 'qbo.entity.edit', client_id: null, environment: null },
    { operation: 'qbo.entity.delete', client_id: null, environment: null },
    { operation: 'entities.manage', client_id: null, environment: null },
  ] : []
  const impliedEntityRead: GrantScope[] = heldGrants.filter((grant) => grant.operation === 'qbo.entity.read')
    .map((grant) => ({ operation: 'client.read', client_id: grant.client_id, environment: null }))
  const sourceGrants = uniqueGrants([...heldGrants, ...impliedEntityRead, ...superAdminGrants,
    ...superAdminGrants.filter((grant) => grant.operation === 'qbo.entity.read').map((grant) => ({ operation: 'client.read', client_id: grant.client_id, environment: null }))])
  const canLoadClients = sourceGrants.some((grant) => isScopedEntityGrant(grant.operation))
  const globalEntityGrants = sourceGrants.filter((grant) => !grant.client_id && isEntityGrant(grant.operation))
  const globalQboGrants = globalEntityGrants.filter((grant) => grant.operation.startsWith('qbo.') || grant.operation.startsWith('report.'))
  const globalManageGrant = sourceGrants.find((grant) => !grant.client_id && grant.operation === 'entities.manage')
  const scopedOperations = [...new Set(sourceGrants.filter((grant) => !grant.client_id && isScopedEntityGrant(grant.operation)).map((grant) => grant.operation))]
  const derivedGrants = clients.flatMap((client) => scopedOperations.map((operation) => ({ operation, client_id: client.id, environment: null })))
  const available = uniqueGrants([...sourceGrants, ...derivedGrants])
  const hasSetupDraft = Boolean(name.trim() || expiresOn || expiryChoice !== 'never')
  const automaticQboRead = globalQboGrants.find((grant) => grant.operation === 'qbo.entity.read')
  const automaticSelection = automaticQboRead ? [grantKey(automaticQboRead)] : []
  const automaticScopeMode = automaticQboRead ? 'all' : 'selected'
  const selectionChanged = scopeMode !== automaticScopeMode || selected.length !== automaticSelection.length || selected.some((key) => !automaticSelection.includes(key))
  const createDirty = Boolean(hasSetupDraft || (globalManageGrant ? purpose || selected.length : selectionChanged))
  const closeCreate = () => {
    if (issued || busy) return
    if (createDirty) setDiscardConfirmOpen(true)
    else setCreateOpen(false)
  }
  const activeKeys = keys.filter((key) => keyState(key) === 'Active')
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  const nameConflict = Boolean(name.trim()) && (serverNameConflict || activeKeys.some((key) => normalizedKeyName(key.name) === normalizedKeyName(name)))
  const historicalKeys = keys.filter((key) => keyState(key) !== 'Active')
    .sort((a, b) => new Date(b.revoked_at ?? b.expires_at ?? b.created_at).getTime()
      - new Date(a.revoked_at ?? a.expires_at ?? a.created_at).getTime())
  const inactiveGroups = ['Revoked', 'Suspended', 'Expired', 'Unavailable']
    .map((status) => ({ status, keys: historicalKeys.filter((key) => keyState(key) === status) }))
    .filter((group) => group.keys.length > 0)
  const expiringKeys = activeKeys.filter((key) => key.expires_at && daysUntil(key.expires_at) <= 30)
  const entityName = (clientId: string) => {
    const client = clients.find((item) => item.id === clientId)
    return client ? disambiguatedEntityName(client, clients) : `Entity ${clientId.slice(0, 8)}`
  }
  const allKeyGrants = keys.flatMap((key) => grants[key.id] ?? [])
  const entityOptions = [...new Set(allKeyGrants.map((grant) => grant.client_id).filter((id): id is string => Boolean(id)))]
    .map((id) => ({ value: id, label: entityName(id) })).sort((a, b) => a.label.localeCompare(b.label))
  if (allKeyGrants.some((grant) => grant.client_id === null)) entityOptions.unshift({ value: 'global', label: 'All-entity access' })
  const hasFilters = Boolean(entityFilter)
  const clearFilters = () => setEntityFilter('')
  const matchesEntityFilter = (key: Key) => {
    const assigned = grants[key.id] ?? []
    return !entityFilter || assigned.some((grant) =>
      entityFilter === 'global' ? grant.client_id === null : grant.client_id === entityFilter || grant.client_id === null)
  }
  const filteredActiveKeys = activeKeys.filter(matchesEntityFilter)
  const filteredInactiveGroups = inactiveGroups.map((group) => ({ ...group, keys: group.keys.filter(matchesEntityFilter) }))
  const filteredCount = keys.filter(matchesEntityFilter).length
  const selectedKeys = new Set(selected)
  const selectedGrants = available.filter((grant) => selectedKeys.has(grantKey(grant)))
  const selectedForPurpose = selectedGrants.filter((grant) => purpose === 'qbo'
    ? grant.operation.startsWith('qbo.') || grant.operation.startsWith('report.')
    : grant.operation === 'client.read')
  const canIssuePurpose = purpose === 'qbo'
    ? selectedForPurpose.length > 0
    : purpose === 'entities' && Boolean(globalManageGrant && selectedForPurpose.some((grant) => grant.operation === 'client.read'))
  const entityChoices = [...clients].sort((a, b) => entityClientName(a).localeCompare(entityClientName(b)) || a.name.localeCompare(b.name))
    .filter((client) => matchesEntityOrClient(client, entitySearch))
  const selectedEntityActions = new Map<string, number>()
  for (const grant of selectedGrants) {
    if (grant.client_id && isScopedEntityGrant(grant.operation)) {
      selectedEntityActions.set(grant.client_id, (selectedEntityActions.get(grant.client_id) ?? 0) + 1)
    }
  }
  const selectedEntityCount = selectedEntityActions.size
  const visibleEntityChoices = entityChoices.filter((client) => !showSelectedEntities || selectedEntityActions.has(client.id)).slice(0, 50)
  const visibleEntityGroups = groupEntitiesByClient(visibleEntityChoices)
  const grantsByEntity = new Map<string, GrantScope[]>()
  for (const grant of available) {
    if (!grant.client_id || !isScopedEntityGrant(grant.operation)) continue
    grantsByEntity.set(grant.client_id, [...(grantsByEntity.get(grant.client_id) ?? []), grant])
  }
  const entityGrants = (clientId: string) => grantsByEntity.get(clientId) ?? []
  const allAvailableQboReads = clients.flatMap((client) => {
    const read = entityGrants(client.id).find((grant) => grant.operation === 'qbo.entity.read')
    return read ? [read] : []
  })
  const allAvailableQboEdits = clients.flatMap((client) => {
    if (!entityGrants(client.id).some((grant) => grant.operation === 'qbo.entity.read')) return []
    const edit = entityGrants(client.id).find((grant) => grant.operation === 'qbo.entity.edit')
    return edit ? [edit] : []
  })
  const allAvailableQboEditKeys = allAvailableQboEdits.map(grantKey)
  const canEditAllAvailableQbo = allAvailableQboReads.length > 0 && allAvailableQboEdits.length === allAvailableQboReads.length
  const allAvailableQboEditsSelected = allAvailableQboEditKeys.length > 0 && allAvailableQboEditKeys.every((key) => selectedKeys.has(key))
  const toggleAllAvailableQboEdits = () => setSelected((current) => allAvailableQboEditsSelected
    ? current.filter((key) => !allAvailableQboEditKeys.includes(key))
    : [...new Set([...current, ...allAvailableQboEditKeys])])
  const preferredRead = (choices: GrantScope[]) => purpose === 'qbo'
    ? choices.find((grant) => grant.operation === 'qbo.entity.read')
    : choices.find((grant) => grant.operation === 'client.read')
  const preferredEntityGrant = (choices: GrantScope[]) => preferredRead(choices)
  const selectableEntityChoices = entityChoices.filter((client) => preferredEntityGrant(entityGrants(client.id)))
  const selectedEntityIds = [...selectedEntityActions.keys()]
  const selectAllEntities = () => setSelected((current) => [...new Set([...current, ...selectableEntityChoices.map((client) => grantKey(preferredEntityGrant(entityGrants(client.id))!))])])
  const entityReadGrants = available.filter((grant) => grant.operation === 'client.read' && grant.client_id)
  const globalEntityReadGrant = available.find((grant) => grant.operation === 'client.read' && !grant.client_id && grant.environment === null)
  const entityReadByClient = new Map(entityReadGrants.map((grant) => [grant.client_id!, grant]))
  const entityReadChoices = entityChoices.flatMap((client) => {
    const grant = entityReadByClient.get(client.id)
    return grant ? [{ client, grant }] : []
  })
  const visibleEntityReadChoices = entityReadChoices.filter(({ grant }) => !showSelectedEntities || selectedKeys.has(grantKey(grant))).slice(0, 50)
  const visibleEntityReadGroups = groupEntitiesByClient(visibleEntityReadChoices.map(({ client }) => client))
  const selectedEntityReadCount = globalEntityReadGrant && selectedKeys.has(grantKey(globalEntityReadGrant))
    ? entityReadGrants.length : entityReadGrants.filter((grant) => selectedKeys.has(grantKey(grant))).length
  const reviewScope = purpose === 'qbo' && scopeMode === 'all' ? globalQboGrants.length ? 'All current and future entities' : `${selectedEntityCount} current available entities`
    : purpose === 'entities' && scopeMode === 'all' && globalEntityReadGrant && selectedKeys.has(grantKey(globalEntityReadGrant)) ? 'All current and future entities'
      : `${purpose === 'entities' ? selectedEntityReadCount : selectedEntityCount} selected entities`
  const qboEntityActionSets = selectedEntityIds.map((id) => selectedForPurpose.filter((grant) => grant.client_id === id).map((grant) => grant.operation).sort().join('|'))
  const qboActionLabels = keyScopeLabels(selectedForPurpose.map((grant) => grant.operation)).join(' · ') || 'No actions selected'
  const reviewActions = purpose === 'entities' ? scopeMode === 'all' ? 'Create entities · Manage accessible entities' : 'Create entities · Manage selected entities'
    : new Set(qboEntityActionSets).size > 1 ? `${qboActionLabels} (varies by entity)` : qboActionLabels
  const reviewExpiration = expiryChoice === 'never' ? 'Until revoked' : expiresOn
    ? new Date(`${expiresOn}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Choose a date'
  const toggleEntityRead = (grant: GrantScope) => {
    setScopeMode('selected')
    const key = grantKey(grant)
    const globalKey = globalEntityReadGrant ? grantKey(globalEntityReadGrant) : null
    setSelected((current) => {
      const withoutGlobal = current.filter((value) => value !== globalKey)
      return withoutGlobal.includes(key) ? withoutGlobal.filter((value) => value !== key) : [...withoutGlobal, key]
    })
  }
  const selectAllEntityReads = () => {
    const matches = entityReadChoices.map(({ grant }) => grantKey(grant))
    setSelected((current) => [...new Set([...current, ...matches])])
  }
  const clearEntityReads = () => {
    const readKeys = new Set(entityReadGrants.map(grantKey))
    if (globalEntityReadGrant) readKeys.add(grantKey(globalEntityReadGrant))
    setSelected((current) => current.filter((key) => !readKeys.has(key)))
    setScopeMode('selected')
  }
  const clearEntitySelection = () => {
    const entityKeys = new Set(available.filter((grant) => isScopedEntityGrant(grant.operation)).map(grantKey))
    setSelected((current) => current.filter((key) => !entityKeys.has(key)))
  }
  const toggleEntity = (clientId: string) => {
    const choices = entityGrants(clientId)
    const firstAction = preferredEntityGrant(choices)
    if (!firstAction) return
    setSelected((current) => current.some((key) => choices.some((grant) => grantKey(grant) === key))
      ? current.filter((key) => !choices.some((grant) => grantKey(grant) === key))
      : [...current, grantKey(firstAction)])
  }
  const toggleAccess = (choices: GrantScope[], action: 'read' | 'edit') => {
    const readGrant = choices.find((grant) => grant.operation === 'qbo.entity.read')
    const editGrant = choices.find((grant) => grant.operation === 'qbo.entity.edit')
    const target = action === 'read' ? readGrant : editGrant
    if (!readGrant || !target) return
    setSelected((current) => {
      const values = new Set(current)
      const key = grantKey(target)
      if (values.has(key)) {
        if (action === 'read' && editGrant && values.has(grantKey(editGrant))) return current
        values.delete(key)
      } else {
        values.add(key)
        if (action !== 'read') values.add(grantKey(readGrant))
      }
      return [...values]
    })
  }
  const accessLevelControls = (choices: GrantScope[], label: string) => {
    const readGrant = choices.find((grant) => grant.operation === 'qbo.entity.read')
    const editGrant = choices.find((grant) => grant.operation === 'qbo.entity.edit')
    if (!readGrant) return <p className="text-sm text-slate-600">Entity details only — no QuickBooks data access is available from your account.</p>
    const hasRead = selectedKeys.has(grantKey(readGrant))
    const hasEdit = Boolean(editGrant && selectedKeys.has(grantKey(editGrant)))
    return <div role="group" aria-label={`${label} QBO access level`} className="grid gap-2 sm:grid-cols-2">
      <button type="button" aria-label="Read" aria-pressed={hasRead} aria-disabled={hasEdit || undefined} disabled={hasEdit} onClick={() => toggleAccess(choices, 'read')} className={`rounded-lg border px-3 py-2.5 text-left text-sm font-semibold ${hasRead ? 'border-hq-teal bg-teal-50 text-hq-teal' : 'border-slate-200 text-slate-800 hover:border-hq-teal hover:bg-slate-50 hover:text-hq-teal'} disabled:cursor-default`}>Read{hasRead && hasEdit && <span className="mt-0.5 block text-xs font-normal text-slate-600">Required</span>}</button>
      {editGrant && <button type="button" aria-pressed={hasEdit} onClick={() => toggleAccess(choices, 'edit')} className={`rounded-lg border px-3 py-2.5 text-left text-sm font-semibold ${hasEdit ? 'border-hq-teal bg-teal-50 text-hq-teal' : 'border-slate-200 text-slate-800 hover:border-hq-teal hover:bg-slate-50 hover:text-hq-teal'}`}>Edit</button>}
    </div>
  }
  const choosePurpose = (next: 'qbo' | 'entities') => {
    setPurpose(next)
    setShowSelectedEntities(false)
    if (next === 'qbo') {
      selectedScopeDraft.current = []
      const globalRead = globalQboGrants.find((grant) => grant.operation === 'qbo.entity.read')
      allScopeDraft.current = globalRead ? [grantKey(globalRead)] : null
      setScopeMode(globalRead ? 'all' : 'selected')
      setSelected(globalRead ? [grantKey(globalRead)] : [])
    } else {
      selectedScopeDraft.current = globalEntityReadGrant ? [] : entityReadGrants.map(grantKey)
      allScopeDraft.current = globalEntityReadGrant ? [grantKey(globalEntityReadGrant)] : entityReadGrants.map(grantKey)
      setScopeMode('all')
      setSelected(globalEntityReadGrant ? [grantKey(globalEntityReadGrant)] : entityReadGrants.map(grantKey))
    }
  }
  const resetCreate = () => {
    setName('')
    setPurpose(null)
    setKeyStep('purpose')
    setServerNameConflict(false)
    setExpiresOn('')
    setExpiryChoice('never')
    setSelected([])
    selectedScopeDraft.current = []
    allScopeDraft.current = null
    setScopeMode('all')
    setEntitySearch('')
    setShowSelectedEntities(false)
    setError(null)
  }
  const switchScope = (next: 'all' | 'selected') => {
    if (next === scopeMode) return
    const entityKeys = new Set(available.filter((grant) => isScopedEntityGrant(grant.operation)).map(grantKey))
    if (scopeMode === 'selected') selectedScopeDraft.current = selected.filter((key) => entityKeys.has(key))
    else allScopeDraft.current = selected.filter((key) => entityKeys.has(key))
    const readGrant = purpose === 'entities' ? globalEntityReadGrant : preferredRead(globalEntityGrants)
    const nextEntityKeys = next === 'selected' ? selectedScopeDraft.current
      : allScopeDraft.current ?? (readGrant ? [grantKey(readGrant)]
        : purpose === 'entities' ? entityReadGrants.map(grantKey) : allAvailableQboReads.map(grantKey))
    setSelected((current) => [...new Set([...current.filter((key) => !entityKeys.has(key)), ...nextEntityKeys])])
    setScopeMode(next)
  }

  const refresh = async () => {
    const [listed, currentPolicy] = await Promise.all([
      apiRequest<Key[]>('/access/keys'), apiRequest<Policy>('/access/keys/policy'),
    ])
    const keyGrants = await Promise.all(listed.map((key) =>
      apiRequest<KeyGrant[]>(`/access/grants?api_key_id=${key.id}`)))
    setKeys(listed)
    setPolicy(currentPolicy)
    setGrants(Object.fromEntries(listed.map((key, index) => [key.id, keyGrants[index]])))
  }

  useEffect(() => {
    if (kind !== 'google') return
    let active = true
    void refresh().catch((cause) => { if (active) setError(errorText(cause)) })
      .finally(() => { if (active) setLoading(false) })
    if (canLoadClients) {
      setClientsLoading(true)
      setClientLoadError(false)
      void apiRequest<Client[]>('/clients').then((value) => { if (active) { setClients(value); setClientLoadError(false) } })
        .catch(() => { if (active) { setClients([]); setClientLoadError(true) } })
        .finally(() => { if (active) setClientsLoading(false) })
    } else {
      setClients([])
      setClientsLoading(false)
    }
    return () => { active = false }
  // Initial session identity determines which owner's records are loaded.
  }, [kind, access?.user.id, canLoadClients])

  const run = async (work: () => Promise<void>) => {
    setBusy(true); setError(null); setNotice(null)
    try { await work() } catch (cause) { setError(errorText(cause)) }
    finally { setBusy(false) }
  }

  const copyIssuedKey = async () => {
    if (!issued) return
    try {
      await navigator.clipboard.writeText(issued.secret)
      setCopyState('copied')
    } catch {
      setCopyState('failed')
    }
  }

  const create = (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim()) { setError('Name this key before continuing.'); return }
    if (nameConflict) { setServerNameConflict(true); nameRef.current?.focus(); return }
    if (!selected.length) { setError('Choose at least one entity or permission.'); return }
    if (expiryChoice === 'custom' && !expiresOn) { setError('Choose an expiration date.'); return }
    void run(async () => {
      if (!purpose) { setError('Choose a key purpose.'); return }
      const selectedGrants = available.filter((grant) => selected.includes(grantKey(grant)) && (purpose === 'qbo'
        ? grant.operation.startsWith('qbo.') || grant.operation.startsWith('report.')
        : grant.operation === 'client.read'))
        .map(({ operation, client_id, environment }) => ({ operation, client_id, environment }))
      let result: IssuedKey
      try {
        result = await apiRequest<IssuedKey>('/access/keys', {
          method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() },
          body: JSON.stringify({ name: name.trim(), purpose, expires_at: expiresOn ? new Date(`${expiresOn}T23:59:59`).toISOString() : null, grants: selectedGrants }),
        })
      } catch (cause) {
        if (cause instanceof Error && 'status' in cause && cause.status === 409 && cause.message === duplicateKeyNameMessage) {
          setServerNameConflict(true)
          nameRef.current?.focus()
          return
        }
        if (cause instanceof Error && 'status' in cause && typeof cause.status === 'number' && cause.status < 500) throw cause
        throw new Error(`Could not confirm issuance. Check your key list before trying again. ${errorText(cause)}`)
      }
      setCopyState('idle')
      setIssued(result)
      setCreateOpen(false)
      setPurpose(null)
      await refresh()
      setEntityFilter('')
      setNotice('API key created.')
    })
  }

  const confirmPending = () => {
    if (!pending) return
    const { key, kind: action } = pending
    setPending(null)
    void run(async () => {
      if (action === 'revoke') {
        await apiRequest(`/access/keys/${key.id}/revoke`, { method: 'POST' })
        await refresh()
        setNotice('Key revoked. Requests using it are now rejected.')
        return
      }
      let result: IssuedKey
      try {
        result = await apiRequest<IssuedKey>(`/access/keys/${key.id}/rotate`, {
          method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() },
          body: JSON.stringify({ name: key.name, expires_at: null }),
        })
      } catch (cause) {
        throw new Error(`Could not confirm rotation. Check your key list before trying again. ${errorText(cause)}`)
      }
      setCopyState('idle')
      setIssued(result)
      await refresh()
      setNotice('Replacement key created. The previous key no longer works; update the connected tool now.')
    })
  }

  if (kind !== 'google') return <p className="text-sm text-slate-700">Sign in with an approved Google account to manage your keys.</p>
  return <div className="access-view mx-auto max-w-5xl space-y-5">
    <AccountNavigation />
    {error && !createOpen && !issued && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    {notice && !issued && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    {!loading && !available.length && <p className="text-sm text-slate-600">You need entity or QuickBooks permissions to create a key. Ask an administrator to review your access.</p>}
    {policy && policy.active_count >= policy.active_limit && <p className="text-sm text-amber-800">{policy.active_limit}-key limit reached. Replace an existing key or revoke one you no longer use.</p>}
    <section aria-label="API keys" className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-xl font-semibold text-slate-950">Your API keys</h1>
        {expiringKeys.length > 0 && <button type="button" onClick={() => setInfoOpen('expiring')} className="inline-flex items-center gap-1.5 rounded-md px-1 py-1 text-sm font-medium text-amber-800 underline decoration-amber-400 underline-offset-4 hover:text-amber-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"><Clock3 aria-hidden="true" size={16} />{expiringKeys.length} {expiringKeys.length === 1 ? 'key expires' : 'keys expire'} within 30 days</button>}
        <button type="button" aria-label="Create API key" disabled={loading || busy || !sourceGrants.length || !!policy && policy.active_count >= policy.active_limit} onClick={() => { resetCreate(); if (!globalManageGrant) { choosePurpose('qbo'); setKeyStep('setup') } setCreateOpen(true) }} className="icon-first-action ml-auto rounded-lg bg-hq-teal px-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal disabled:opacity-50"><Plus aria-hidden="true" className="h-4 w-4" /><span className="icon-first-label">Create API key</span></button>
      </div>
      {!loading && keys.length > 1 && <div className="rounded-xl border border-slate-200 bg-white px-5 py-3 shadow-sm" aria-label="Filter API keys">
        <FilterDropdown label="Entity" placeholder="All entities" value={entityFilter} options={[{ value: '', label: 'Any entity' }, ...entityOptions]} onChange={setEntityFilter} />
        {hasFilters && <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-slate-600"><span role="status">{filteredCount} of {keys.length} keys shown</span><button type="button" onClick={clearFilters} className="icon-first-action rounded-md px-2 py-1 font-medium text-hq-teal hover:bg-teal-50"><X aria-hidden="true" size={14} /><span className="icon-first-label">Clear filters</span></button></div>}
      </div>}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <button type="button" aria-expanded={activeExpanded} aria-controls="my-active-api-keys" onClick={() => { setOpenEntityKey(null); setActiveExpanded((value) => !value) }} className="flex w-full items-center justify-between gap-3 rounded-t-xl bg-slate-50 px-5 py-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-hq-teal">
        <span className="flex items-center gap-2.5"><ChevronDown aria-hidden="true" className={`h-4 w-4 text-slate-500 transition-transform ${activeExpanded ? '' : '-rotate-90'}`} /><span className="text-sm font-semibold text-slate-900">Active</span></span>
        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">{policy ? `${policy.active_count} of ${policy.active_limit} active` : `${activeKeys.length} active`}</span>
      </button>
      {activeExpanded && <div id="my-active-api-keys" className="border-t border-slate-200">
      {loading ? <p role="status" className="p-5 text-sm">Loading keys…</p> : !activeKeys.length
        ? <div className="px-6 py-9 text-center"><KeyRound aria-hidden="true" className="mx-auto mb-3 h-7 w-7 text-slate-400" /><p className="font-semibold text-slate-900">No active keys yet</p><p className="mt-1 text-sm text-slate-600">Create a key when you are ready to connect a tool.</p></div>
        : !filteredActiveKeys.length ? <div className="px-6 py-9 text-center"><p className="font-semibold text-slate-900">No active keys match this entity</p></div>
        : <div>
          <div aria-hidden="true" className="hidden gap-4 border-b border-slate-200 bg-slate-50/40 px-5 py-2 pr-48 text-xs font-medium text-slate-500 lg:grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,.7fr)_minmax(0,1.2fr)]"><span>Key</span><span>Expires</span><span>Coverage</span></div>
          <ul className="divide-y divide-slate-100">{filteredActiveKeys.map((key) => {
          const assigned = grants[key.id] ?? []
          const allEntities = assigned.some((grant) => !grant.client_id)
          const entityNames = [...new Set(assigned.map((grant) => grant.client_id).filter((id): id is string => Boolean(id)))].map(entityName).sort((a, b) => a.localeCompare(b))
          return <li key={key.id} className="relative grid gap-x-4 gap-y-2 px-5 py-3 pr-16 sm:pr-48 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,.7fr)_minmax(0,1.2fr)] lg:items-center">
            <div className="min-w-0">
              <span className="block truncate text-sm font-semibold text-slate-900" title={key.name}>{key.name}</span>
              <p className="mt-0.5 truncate text-xs text-slate-500"><span className="font-mono">{key.secret_suffix ? `••••${key.secret_suffix}` : 'Suffix unavailable'}</span><span className="mx-1.5">·</span>{keyPurposeLabel(key.purpose)}</p>
            </div>
            <p className="text-sm text-slate-700"><span className="mr-2 text-xs font-medium text-slate-500 lg:sr-only">Expires</span>{key.expires_at ? dateLabel(key.expires_at) : 'No expiry'}</p>
            <div className="min-w-0"><span className="mr-2 text-xs font-medium text-slate-500 lg:sr-only">Coverage</span><KeyCoverage names={entityNames} allEntities={allEntities} keyName={key.name} open={openEntityKey === key.id} onToggle={() => setOpenEntityKey((current) => current === key.id ? null : key.id)} onClose={() => setOpenEntityKey(null)} /></div>
          <KeyActionsMenu keyName={key.name} keySuffix={key.secret_suffix} disabled={busy} onReplace={() => {
            if ((key.purpose ?? 'legacy_mixed') === 'legacy_mixed') {
              setNotice('Legacy mixed keys cannot be replaced as one key. Create separate QBO and entity operation keys, then update the tools that use them.')
              return
            }
            setPending({ kind: 'rotate', key })
          }} onRevoke={() => setPending({ kind: 'revoke', key })} />
          </li>
        })}</ul></div>}
      </div>}
      </div>
    </section>
    {!loading && filteredInactiveGroups.map(({ status, keys: groupKeys }) => {
      const expanded = expandedInactiveStates[status] ?? false
      const groupId = `my-${status.toLowerCase()}-api-keys`
      const dateHeading = status === 'Revoked' ? 'Revoked' : status === 'Expired' ? 'Expired' : 'Created'
      return <section key={status} aria-label={`${status} API keys`} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <button type="button" aria-expanded={expanded} aria-controls={groupId} onClick={() => setExpandedInactiveStates((current) => ({ ...current, [status]: !expanded }))} className="flex w-full items-center justify-between gap-3 bg-slate-50 px-5 py-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-hq-teal">
          <span className="flex items-center gap-2.5"><ChevronDown aria-hidden="true" className={`h-4 w-4 text-slate-500 transition-transform ${expanded ? '' : '-rotate-90'}`} /><span className="text-sm font-semibold text-slate-900">{status}</span></span>
          <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-700">{groupKeys.length}</span>
        </button>
        {expanded && <div id={groupId} className="border-t border-slate-200">
          <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1fr)_8rem] gap-3 border-b border-slate-100 bg-slate-50/40 px-5 py-2 text-xs font-medium text-slate-500 sm:grid"><span>Key</span><span>{dateHeading}</span></div>
          {groupKeys.length ? <ul className="divide-y divide-slate-100">{groupKeys.map((key) => <li key={key.id} className="grid gap-x-3 gap-y-1 px-5 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_8rem] sm:items-center"><span className="min-w-0 truncate font-medium text-slate-900">{key.name} <span className="font-mono text-xs font-normal text-slate-500">{key.secret_suffix ? `••••${key.secret_suffix}` : ''}</span></span><span className="text-xs text-slate-600">{dateLabel(status === 'Revoked' ? key.revoked_at ?? key.created_at : status === 'Expired' ? key.expires_at : key.created_at)}</span></li>)}</ul> : <p className="px-5 py-5 text-sm text-slate-500">No {status.toLowerCase()} keys match this entity.</p>}
        </div>}
      </section>
    })}
    <dialog ref={infoDialogRef} aria-label="Keys expiring soon" onCancel={(event) => { event.preventDefault(); setInfoOpen(null) }} onClick={(event) => { if (event.target === event.currentTarget) setInfoOpen(null) }} className="fixed left-1/2 top-1/2 m-0 max-h-[85vh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/60 backdrop:backdrop-blur-sm">
      {infoOpen && <div className="p-5">
        <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">Keys expiring soon</h2><button type="button" aria-label="Close" onClick={() => setInfoOpen(null)} className="icon-first-action rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"><X aria-hidden="true" size={18} /><span className="icon-first-label">Close</span></button></div>
        <p className="mt-1 text-sm text-slate-600">Replace each key and update the tool that uses it before the expiry date.</p>
        <ul className="mt-4 divide-y divide-slate-100">{expiringKeys.map((key) => <li key={key.id} className="py-3 text-sm"><span className="font-semibold">{key.name} {key.secret_suffix ? `••••${key.secret_suffix}` : ''}</span><span className="block text-slate-600">Expires {dateLabel(key.expires_at)} ({daysUntil(key.expires_at!)} days)</span></li>)}</ul>
      </div>}
    </dialog>
    <dialog ref={createDialogRef} aria-label={issued ? 'New API key secret' : 'Create API key'} onKeyDown={modalEnterAction} onCancel={(event) => { event.preventDefault(); closeCreate() }} onMouseDown={(event) => { if (event.target === event.currentTarget) closeCreate() }} className={`fixed left-1/2 top-1/2 m-0 max-h-[90dvh] w-[calc(100%-2rem)] ${issued ? 'max-w-xl' : 'max-w-3xl'} -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/60 backdrop:backdrop-blur-sm`}>
      {issued ? <div className="p-6">
        <h2 className="text-xl font-semibold text-slate-950">Your new API key</h2>
        <p className="mt-1 break-words text-sm text-slate-600">{issued.name}</p>
        <div className="mt-5 flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950" role="note">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          <div><p className="text-sm font-semibold">Shown only once</p><p className="mt-1 text-sm leading-relaxed">Copy it to your approved secret store. Do not put it in code or logs.</p></div>
        </div>
        <div className="mt-5"><p className="mb-2 text-sm font-semibold text-slate-900">API key</p><div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center"><code className="min-w-0 flex-1 select-all break-all text-sm text-slate-900" data-testid="new-key-secret">{issued.secret}</code><button type="button" onClick={() => void copyIssuedKey()} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-hq-teal bg-white px-3 text-sm font-semibold text-hq-teal hover:bg-teal-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal">{copyState === 'copied' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}{copyState === 'copied' ? 'Copied' : 'Copy key'}</button></div></div>
        {copyState === 'copied' && <p role="status" className="mt-2 text-sm text-emerald-800">Copied to clipboard.</p>}
        {copyState === 'failed' && <p role="alert" className="mt-2 text-sm text-rose-800">Could not copy automatically. Select the key above and copy it manually.</p>}
        {busy && <p role="status" className="mt-3 text-sm text-slate-600">Finishing key setup...</p>}
        {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
        {issued.replaces_key_id && <p className="mt-5 text-sm text-slate-600">The previous key is revoked. Update the connected tool now.</p>}
        <div className="mt-6 flex justify-end border-t border-slate-200 pt-4"><button type="button" disabled={busy} onClick={() => setIssued(null)} className="rounded-lg bg-hq-teal px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Done</button></div>
      </div> : <form onSubmit={create} className="flex max-h-[90dvh] min-w-0 flex-col">
        <div data-dialog-header className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
          <h2 className="text-xl font-semibold text-slate-950">Create an API key</h2>
          <button type="button" aria-label="Close API key setup" disabled={busy} onClick={closeCreate} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-hq-teal disabled:opacity-50"><X aria-hidden="true" className="h-4 w-4" /></button>
        </div>
        {globalManageGrant && <div role="group" aria-label="API key setup steps" className="grid grid-cols-2 border-b border-slate-200 px-6"><button type="button" aria-current={keyStep === 'purpose' ? 'step' : undefined} onClick={() => setKeyStep('purpose')} className={`border-b-2 py-3 text-sm font-semibold ${keyStep === 'purpose' ? 'border-hq-teal text-hq-teal' : 'border-transparent text-slate-600'}`}>1 · Purpose</button><button type="button" aria-current={keyStep === 'setup' ? 'step' : undefined} disabled={!purpose} onClick={() => setKeyStep('setup')} className={`border-b-2 py-3 text-sm font-semibold disabled:opacity-50 ${keyStep === 'setup' ? 'border-hq-teal text-hq-teal' : 'border-transparent text-slate-600'}`}>2 · Details & access</button></div>}
        {keyStep === 'setup' && purpose && <div data-key-purpose className="shrink-0 border-b border-slate-100 bg-white px-6 py-3 text-sm"><span className="mr-2 text-slate-600">Key purpose</span><span className="font-semibold text-hq-teal">{purpose === 'qbo' ? 'Work with QuickBooks data' : 'Administer QBO Gateway entities'}</span></div>}
        <div data-dialog-body className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-6 py-5">
          {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
          {keyStep === 'setup' && <>
          <label className="block text-sm font-medium text-slate-800">Key name
            <input ref={nameRef} aria-label="Key name" aria-invalid={nameConflict || undefined} aria-describedby={nameConflict ? 'key-name-error' : undefined} required maxLength={100} value={name} onChange={(event) => { setName(event.target.value); setServerNameConflict(false) }} placeholder="Name of the tool or integration" className={`mt-2 block w-full rounded-lg border px-3 py-2 font-normal ${nameConflict ? 'border-rose-500' : 'border-slate-300'}`} />
            {nameConflict && <span id="key-name-error" role="alert" className="mt-1.5 block text-xs font-normal text-rose-700">An active key already uses this name. Choose a distinct name or replace the existing key.</span>}
          </label>
          </>}
          {keyStep === 'purpose' &&
          <fieldset>
            <legend className="text-base font-semibold text-slate-950">Choose a purpose</legend>
            <p className="mt-1 text-sm text-slate-600">Each key has one purpose. Choose what this key needs to do.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button type="button" aria-pressed={purpose === 'qbo'} onClick={() => choosePurpose('qbo')} className={`group flex min-h-40 flex-col rounded-xl border p-4 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal ${purpose === 'qbo' ? 'border-hq-teal bg-teal-50 ring-1 ring-hq-teal' : 'border-slate-200 bg-white hover:border-hq-teal hover:bg-slate-50'}`}>
                <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${purpose === 'qbo' ? 'bg-white text-hq-teal' : 'bg-slate-100 text-slate-600'}`}><KeyRound aria-hidden="true" className="h-5 w-5" /></span>
                <span className="mt-4 block text-sm font-semibold text-slate-950 group-hover:text-hq-teal">Work with QuickBooks data</span><span className="mt-1 block text-xs leading-5 text-slate-600">Read or update QuickBooks records, such as customers, invoices, and vendors, for authorized entities.</span>
              </button>
              <button type="button" aria-pressed={purpose === 'entities'} onClick={() => choosePurpose('entities')} className={`group flex min-h-40 flex-col rounded-xl border p-4 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal ${purpose === 'entities' ? 'border-hq-teal bg-teal-50 ring-1 ring-hq-teal' : 'border-slate-200 bg-white hover:border-hq-teal hover:bg-slate-50'}`}>
                <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${purpose === 'entities' ? 'bg-white text-hq-teal' : 'bg-slate-100 text-slate-600'}`}><Settings2 aria-hidden="true" className="h-5 w-5" /></span>
                <span className="mt-4 block text-sm font-semibold text-slate-950 group-hover:text-hq-teal">Administer QBO Gateway entities</span><span className="mt-1 block text-xs leading-5 text-slate-600">Create or manage entities registered in QBO Gateway. Does not allow reading or changing their QuickBooks records.</span>
              </button>
            </div>
          </fieldset>}
          {keyStep === 'setup' && <KeyExpiryPicker choice={expiryChoice} date={expiresOn} maximumDays={policy?.maximum_expiration_days ?? 120} onChange={(nextChoice, nextDate) => { setExpiryChoice(nextChoice); setExpiresOn(nextDate) }} />}
          {keyStep === 'setup' && purpose && <>
          <section aria-label="Key permissions">
            <div className="mb-3 flex items-center gap-1"><h3 className="text-sm font-semibold text-slate-900">Entity scope</h3><InfoTooltip label="About key access" placement="top" text={purpose === 'entities' ? 'This key cannot exceed your own access. It can create new entities; updating or deleting existing ones is limited to the entities selected below.' : 'Choose the entities and actions below. This key cannot exceed your own access.'} /></div>
            <fieldset><legend className="sr-only">Choose key permissions</legend>
                {purpose === 'qbo' && <div><div className="grid gap-2 sm:grid-cols-2"><button type="button" aria-label="Selected entities" aria-pressed={scopeMode === 'selected'} disabled={!clients.length} onClick={() => switchScope('selected')} className={`rounded-lg border px-4 py-3 text-left text-sm font-semibold disabled:opacity-50 ${scopeMode === 'selected' ? 'border-hq-teal bg-teal-50 text-hq-teal' : 'border-slate-200 text-slate-900 hover:bg-slate-50 hover:text-hq-teal'}`}>Selected entities<span className="mt-0.5 block text-xs font-normal text-slate-600">{clientsLoading ? 'Loading…' : clients.length ? `${clients.length} available` : 'No entities available'}</span></button><button type="button" aria-pressed={scopeMode === 'all'} disabled={!globalQboGrants.length && (clientsLoading || !allAvailableQboReads.length)} onClick={() => switchScope('all')} className={`rounded-lg border px-4 py-3 text-left text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${scopeMode === 'all' ? 'border-hq-teal bg-teal-50 text-hq-teal' : 'border-slate-200 text-slate-900 hover:bg-slate-50 hover:text-hq-teal'}`}>{globalQboGrants.length ? 'All entities' : 'All available entities'}<span className="mt-0.5 block text-xs font-normal text-slate-600">{globalQboGrants.length ? 'Current and future' : clientsLoading ? 'Loading entities…' : `${allAvailableQboReads.length} current available`}</span></button></div>{clientLoadError && <p role="alert" className="mt-2 text-xs text-rose-700">Could not load entities. Try again after reopening this page.</p>}</div>}
                {purpose === 'qbo' && scopeMode === 'all' && globalQboGrants.length > 0 && <div className="mt-5"><p className="mb-2 text-sm font-semibold text-slate-900">Permissions for all entities</p>{accessLevelControls(globalQboGrants, 'All entities')}</div>}
                {purpose === 'qbo' && scopeMode === 'all' && globalQboGrants.length === 0 && <div className="mt-5"><p className="mb-2 text-sm font-semibold text-slate-900">Permissions for all available entities</p><div role="group" aria-label="All available entities QBO access level" className="grid gap-2 sm:grid-cols-2"><span className="rounded-lg border border-hq-teal bg-teal-50 px-3 py-2.5 text-sm font-semibold text-hq-teal">Read</span>{canEditAllAvailableQbo && <button type="button" aria-pressed={allAvailableQboEditsSelected} onClick={toggleAllAvailableQboEdits} className={`rounded-lg border px-3 py-2.5 text-left text-sm font-semibold ${allAvailableQboEditsSelected ? 'border-hq-teal bg-teal-50 text-hq-teal' : 'border-slate-200 text-slate-800 hover:border-hq-teal hover:bg-slate-50 hover:text-hq-teal'}`}>Edit</button>}</div><p className="mt-2 text-xs text-slate-600">Current entities only. Future entities are not included.</p></div>}
                {purpose === 'qbo' && scopeMode === 'selected' && <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="flex items-baseline justify-between gap-2"><p className="text-sm font-semibold text-slate-900">Entities</p><span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-hq-teal">{selectedEntityCount} selected</span></div>
                    <label className="sr-only" htmlFor="key-entity-search">Find an entity</label>
                    <input id="key-entity-search" type="search" value={entitySearch} onChange={(event) => setEntitySearch(event.target.value)} placeholder="Search entities" className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-hq-teal focus:outline-none" />
                    <EntitySelectionToolbar allSelected={!selectableEntityChoices.length || selectableEntityChoices.every((client) => selectedEntityActions.has(client.id))} hasSelection={selectedEntityCount > 0} showSelectedOnly={showSelectedEntities} onSelectAll={selectAllEntities} onClear={clearEntitySelection} onToggleSelected={() => setShowSelectedEntities((current) => !current)} />
                    <EntityGroupControls keys={visibleEntityGroups.map((group) => group.key)} collapsed={collapsedEntityGroups} onChange={setCollapsedEntityGroups} />
                    <div className="mt-2 space-y-2">{visibleEntityGroups.map((group) => <section key={group.key} aria-label={`Client ${group.label}`} className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                      <EntityGroupDisclosure label={group.label} open={!collapsedEntityGroups.has(group.key)} onToggle={() => setCollapsedEntityGroups((current) => { const next = new Set(current); if (next.has(group.key)) next.delete(group.key); else next.add(group.key); return next })} />
                      {!collapsedEntityGroups.has(group.key) && group.entities.map((client) => {
                      const choices = entityGrants(client.id)
                      const granted = selectedEntityActions.has(client.id)
                      const editGrant = choices.find((grant) => grant.operation === 'qbo.entity.edit')
                      const editEnabled = Boolean(editGrant && selectedKeys.has(grantKey(editGrant)))
                      return <div key={client.id} className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 ${granted ? 'border-teal-200 bg-teal-50/60' : 'border-transparent'}`}>
                        <button type="button" aria-label={`Select ${disambiguatedEntityName(client, clients)}`} aria-pressed={granted} onClick={() => toggleEntity(client.id)} className="min-w-0 flex-1 text-left"><span className="block truncate text-sm font-medium text-slate-950">{getClientName(client)}</span><span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${granted ? 'bg-teal-50 text-hq-teal' : 'bg-slate-100 text-slate-600'}`}>{granted ? 'Granted' : 'Not granted'}</span></button>
                        {granted && <div role="group" aria-label={`QuickBooks access for ${disambiguatedEntityName(client, clients)}`} className="flex shrink-0 items-center gap-2"><span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-600">Read</span>{editGrant && <button type="button" aria-label={`Edit access for ${disambiguatedEntityName(client, clients)}`} aria-pressed={editEnabled} onClick={() => toggleAccess(choices, 'edit')} className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold ${editEnabled ? 'border-hq-teal bg-teal-50 text-hq-teal' : 'border-slate-200 bg-white text-slate-600 hover:border-hq-teal'}`}>Edit</button>}</div>}
                      </div>
                    })}</section>)}{!visibleEntityChoices.length && <p className="py-3 text-sm text-slate-500">{showSelectedEntities ? 'No selected entities match your search.' : 'No matching entities'}</p>}</div>
                    {entityChoices.length > visibleEntityChoices.length && !showSelectedEntities && <p className="mt-2 text-xs text-slate-500">Showing the first 50. Search to find another entity.</p>}
                </div>}
                {purpose === 'entities' && <div>
                  <p className="mb-3 text-xs text-slate-600">Choose which entities this key may update or delete. Creating entities remains available anywhere.</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <button type="button" aria-label="Selected entities" aria-pressed={scopeMode === 'selected'} onClick={() => switchScope('selected')} className={`rounded-lg border px-4 py-3 text-left text-sm font-semibold ${scopeMode === 'selected' ? 'border-hq-teal bg-teal-50 text-hq-teal' : 'border-slate-200 text-slate-900 hover:bg-slate-50 hover:text-hq-teal'}`}>Selected entities<span className="mt-0.5 block text-xs font-normal text-slate-600">Choose only the entities this key needs</span></button>
                    <button type="button" aria-pressed={scopeMode === 'all'} disabled={clientsLoading} onClick={() => switchScope('all')} className={`rounded-lg border px-4 py-3 text-left text-sm font-semibold disabled:cursor-wait disabled:opacity-60 ${scopeMode === 'all' ? 'border-hq-teal bg-teal-50 text-hq-teal' : 'border-slate-200 text-slate-900 hover:bg-slate-50 hover:text-hq-teal'}`}>All accessible entities<span className="mt-0.5 block text-xs font-normal text-slate-600">{clientsLoading ? 'Loading entities…' : globalEntityReadGrant ? 'Current and future' : `${entityReadGrants.length} entities with access`}</span></button>
                  </div>
                  {scopeMode === 'selected' && <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="flex items-baseline justify-between gap-2"><p className="text-sm font-semibold text-slate-900">Entities</p><span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-hq-teal">{selectedEntityReadCount} selected</span></div>
                    <label className="sr-only" htmlFor="entity-key-scope-search">Find an entity</label>
                    <input id="entity-key-scope-search" type="search" value={entitySearch} onChange={(event) => setEntitySearch(event.target.value)} placeholder="Search entities" className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-hq-teal focus:outline-none" />
                    <EntitySelectionToolbar allSelected={!entityReadChoices.length || entityReadChoices.every(({ grant }) => selectedKeys.has(grantKey(grant)))} hasSelection={selectedEntityReadCount > 0} showSelectedOnly={showSelectedEntities} onSelectAll={selectAllEntityReads} onClear={clearEntityReads} onToggleSelected={() => setShowSelectedEntities((current) => !current)} />
                    <EntityGroupControls keys={visibleEntityReadGroups.map((group) => group.key)} collapsed={collapsedEntityGroups} onChange={setCollapsedEntityGroups} />
                    <div className="mt-2 space-y-2">{visibleEntityReadGroups.map((group) => <section key={group.key} aria-label={`Client ${group.label}`} className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                      <EntityGroupDisclosure label={group.label} open={!collapsedEntityGroups.has(group.key)} onToggle={() => setCollapsedEntityGroups((current) => { const next = new Set(current); if (next.has(group.key)) next.delete(group.key); else next.add(group.key); return next })} />
                      {!collapsedEntityGroups.has(group.key) && group.entities.map((client) => { const grant = entityReadByClient.get(client.id)!; return <button key={client.id} type="button" aria-label={`Select ${disambiguatedEntityName(client, clients)}`} aria-pressed={selectedKeys.has(grantKey(grant))} onClick={() => toggleEntityRead(grant)} className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left text-sm ${selectedKeys.has(grantKey(grant)) ? 'border-hq-teal bg-teal-50 text-slate-950' : 'border-transparent text-slate-900 hover:bg-white'}`}><span className="min-w-0 truncate font-medium">{getClientName(client)}</span><span className="flex h-5 w-5 shrink-0 items-center justify-center">{selectedKeys.has(grantKey(grant)) && <Check aria-hidden="true" className="h-4 w-4 text-hq-teal" />}</span></button> })}
                    </section>)}{!visibleEntityReadChoices.length && <p className="py-3 text-sm text-slate-500">{showSelectedEntities ? 'No selected entities match your search.' : 'No matching entities'}</p>}</div>
                    {entityReadChoices.length > 50 && !showSelectedEntities && <p className="mt-2 text-xs text-slate-500">Showing the first 50. Search to find another entity.</p>}
                  </div>}
                </div>}
            </fieldset>
          </section>
          </>}
        </div>
        <div data-dialog-footer className="shrink-0 border-t border-slate-200 bg-slate-50 px-6 py-3">
          {keyStep === 'setup' && <div aria-label="Key setup summary" className="mb-3 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[1.3fr_1.2fr_1fr]"><p><span className="text-slate-500">Entities</span><span className="ml-2 font-semibold text-slate-800">{reviewScope}</span></p><p><span className="text-slate-500">Actions</span><span className="ml-2 font-semibold text-slate-800">{reviewActions}</span></p><p><span className="text-slate-500">Expires</span><span className="ml-2 font-semibold text-slate-800">{reviewExpiration}</span></p></div>}
          <div className="flex items-center justify-between gap-3"><div>{keyStep === 'setup' ? globalManageGrant && <button type="button" aria-label="Back to key type" disabled={busy} onClick={() => setKeyStep('purpose')} className="icon-first-action rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal disabled:opacity-50"><ChevronRight aria-hidden="true" className="h-4 w-4 rotate-180" /><span className="icon-first-label">Back to purpose</span></button> : hasSetupDraft && <button type="button" aria-label="Reset API key setup" disabled={busy} onClick={resetCreate} className="text-sm font-medium text-slate-600 hover:text-slate-900 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal disabled:opacity-50">Reset setup</button>}</div>{keyStep === 'purpose' ? <button type="button" data-modal-primary aria-label="Continue to key details" disabled={!purpose} onClick={() => { setError(null); setKeyStep('setup') }} className="icon-first-action rounded-lg bg-hq-teal px-3 text-sm font-semibold text-white disabled:opacity-50"><ChevronRight aria-hidden="true" className="h-4 w-4" /><span className="icon-first-label">Continue</span></button> : <button type="submit" data-modal-primary aria-label="Create key" disabled={busy || !canIssuePurpose || nameConflict} className="icon-first-action rounded-lg bg-hq-teal px-3 text-sm font-semibold text-white transition-colors hover:bg-teal-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal disabled:opacity-50"><Check aria-hidden="true" className="h-4 w-4" /><span className="icon-first-label">{busy ? 'Creating API key…' : 'Create API key'}</span></button>}</div>
        </div>
      </form>}
    </dialog>
    <ConfirmDangerModal open={discardConfirmOpen} title="Discard this API key?" description="Your setup has not been saved." confirmLabel="Discard changes" cancelLabel="Keep editing" onCancel={() => setDiscardConfirmOpen(false)} onConfirm={() => { setDiscardConfirmOpen(false); setCreateOpen(false) }} />
    <ConfirmDangerModal open={Boolean(pending)} title={pending?.kind === 'revoke' ? 'Revoke access' : 'Replace key'} description={pending?.kind === 'revoke' ? `${keyIdentity(pending.key)} will stop working immediately. Any tool using it will lose access.` : `The current key for ${pending ? keyIdentity(pending.key) : 'this tool'} will stop working as soon as the replacement is created. Have the tool ready to update.`} confirmLabel={pending?.kind === 'revoke' ? 'Revoke access' : 'Create replacement'} danger={pending?.kind === 'revoke'} onCancel={() => setPending(null)} onConfirm={confirmPending} />
  </div>
}
