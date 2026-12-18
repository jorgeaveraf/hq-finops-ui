import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, X } from 'lucide-react'
import { apiRequest } from '../../api/finopsApi'
import { ConfirmDangerModal } from '../../components/ConfirmDangerModal'
import { modalEnterAction } from '../../components/modalEnterAction'
import { EntityCoverageChoices } from './EntityCoverageChoices'
import { EntitySelectionToolbar } from './EntitySelectionToolbar'
import { EntityGroupControls, EntityGroupDisclosure } from './EntityGroupDisclosure'
import { groupEntitiesByClient } from './entityClientGroups'
import { KeyExpiryPicker, type ExpiryChoice } from './KeyExpiryPicker'
import { KeyQboAccessLevel } from './KeyQboAccessLevel'

type Company = { id: string; name: string; client_group: string | null; client_group_display_name?: string | null; can_edit: boolean }
type IssuedKey = {
  id: string; name: string; status: string; secret_suffix: string | null
  created_at: string; expires_at: string | null; last_used_at: string | null; revoked_at: string | null
  replaces_key_id: string | null; grants: { operation: string; client_id: string; environment: 'sandbox' | 'prod' }[]
  secret: string
}

export function ServiceApiKeyCreate({ companies, onCancel, onCreated }: {
  companies: Company[]
  onCancel: () => void
  onCreated: (key: IssuedKey) => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [serviceName, setServiceName] = useState('')
  const [scope, setScope] = useState<'specific' | 'all'>('specific')
  const [companyIds, setCompanyIds] = useState<string[]>([])
  const [read, setRead] = useState(true)
  const [edit, setEdit] = useState(false)
  const [expiryChoice, setExpiryChoice] = useState<ExpiryChoice>('never')
  const [expiresOn, setExpiresOn] = useState('')
  const [companySearch, setCompanySearch] = useState('')
  const [selectedOnly, setSelectedOnly] = useState(false)
  const [collapsedGroups, setCollapsedGroups] = useState(() => new Set(groupEntitiesByClient(companies).map((group) => group.key)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [discardOpen, setDiscardOpen] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => { if (dialog?.open) dialog.close() }
  }, [])
  const toggle = (items: string[], value: string, update: (values: string[]) => void) =>
    update(items.includes(value) ? items.filter((item) => item !== value) : [...items, value])
  const dirty = Boolean(serviceName.trim() || companyIds.length || edit || expiresOn)
  const requestClose = () => { if (busy) return; if (dirty) setDiscardOpen(true); else onCancel() }
  const selectedCompanies = scope === 'all' ? companies.map((company) => company.id) : companyIds
  const canEdit = selectedCompanies.length > 0 && companies.filter((company) => selectedCompanies.includes(company.id)).every((company) => company.can_edit)
  useEffect(() => { if (!canEdit) setEdit(false) }, [canEdit])
  const canSubmit = Boolean(serviceName.trim() && selectedCompanies.length && read && (!edit || canEdit)
    && (expiryChoice === 'never' || expiresOn))
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canSubmit) return
    setBusy(true); setError(null)
    try {
      const expires_at = expiryChoice === 'never' ? null : new Date(`${expiresOn}T23:59:59`).toISOString()
      const key = await apiRequest<IssuedKey>('/access/service-keys', {
        method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ name: serviceName.trim(), expires_at,
          grants: selectedCompanies.flatMap((client_id) => [
            { operation: 'qbo.entity.read', client_id },
            ...(edit ? [{ operation: 'qbo.entity.edit', client_id }] : []),
          ]) }),
      })
      onCreated(key)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not create service key') }
    finally { setBusy(false) }
  }
  const matchingCompanies = companies.filter((company) =>
    `${company.name} ${company.client_group || ''} ${company.client_group_display_name || ''}`.toLowerCase().includes(companySearch.trim().toLowerCase()))
  const visibleCompanies = matchingCompanies.filter((company) => !selectedOnly || companyIds.includes(company.id))
  const visibleGroups = groupEntitiesByClient(visibleCompanies).sort((a, b) => a.label.localeCompare(b.label))

  return <>
    <dialog ref={dialogRef} aria-label="Create service key" onKeyDown={modalEnterAction}
      onCancel={(event) => { event.preventDefault(); requestClose() }}
      onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose() }}
      className="fixed left-1/2 top-1/2 m-0 max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/60 backdrop:backdrop-blur-sm">
      <form onSubmit={(event) => void submit(event)} className="flex max-h-[90dvh] min-w-0 flex-col">
        <div data-dialog-header className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-100 px-6 py-5">
          <h2 className="text-xl font-semibold text-slate-950">Create service key</h2>
          <button type="button" aria-label="Close service key setup" disabled={busy} onClick={requestClose} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-hq-teal"><X aria-hidden="true" className="h-4 w-4" /></button>
        </div>
        <div data-dialog-body className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-6 py-5">
          {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
          <label className="block text-sm font-medium text-slate-800">Service name<input required maxLength={100} value={serviceName} onChange={(event) => setServiceName(event.target.value)} placeholder="Reporting automation" className="mt-2 block w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
          <KeyExpiryPicker choice={expiryChoice} date={expiresOn} maximumDays={119} onChange={(choice, date) => { setExpiryChoice(choice); setExpiresOn(date) }} />
          <section aria-label="Key permissions">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Entity scope</h3>
            <EntityCoverageChoices label="Entity scope" value={scope} onSelect={setScope} allDisabled={!companies.length} />
            {scope === 'specific' && <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-baseline justify-between gap-2"><p className="text-sm font-semibold text-slate-900">Entities</p><span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-hq-teal">{companyIds.length} selected</span></div>
              <label className="sr-only" htmlFor="service-key-entity-search">Find an entity</label>
              <input id="service-key-entity-search" type="search" value={companySearch} onChange={(event) => { setCompanySearch(event.target.value); if (event.target.value.trim()) setCollapsedGroups(new Set()) }} placeholder="Search entities" className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-hq-teal focus:outline-none" />
              <EntitySelectionToolbar allSelected={matchingCompanies.length > 0 && matchingCompanies.every((company) => companyIds.includes(company.id))} hasSelection={companyIds.length > 0} showSelectedOnly={selectedOnly} onSelectAll={() => setCompanyIds((current) => [...new Set([...current, ...matchingCompanies.map((company) => company.id)])])} onClear={() => setCompanyIds([])} onToggleSelected={() => setSelectedOnly((value) => !value)} />
              <EntityGroupControls keys={visibleGroups.map((group) => group.key)} collapsed={collapsedGroups} onChange={setCollapsedGroups} />
              <div className="mt-2 space-y-2">{visibleGroups.map((group) => { const open = !collapsedGroups.has(group.key); return <section key={group.key} aria-label={`Client ${group.label}`} className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                <EntityGroupDisclosure label={group.label} open={open} onToggle={() => setCollapsedGroups((current) => { const next = new Set(current); if (next.has(group.key)) next.delete(group.key); else next.add(group.key); return next })} />
                {open && group.entities.map((company) => { const selected = companyIds.includes(company.id); return <button key={company.id} type="button" aria-label={`Select ${company.name}`} aria-pressed={selected} onClick={() => toggle(companyIds, company.id, setCompanyIds)} className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm ${selected ? 'bg-teal-50 text-slate-950' : 'text-slate-900 hover:bg-slate-50 hover:text-hq-teal'}`}><span className="min-w-0 truncate font-medium">{company.name}</span>{selected && <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-hq-teal" />}</button> })}
              </section> })}{!visibleGroups.length && <p className="py-3 text-sm text-slate-500">No matching entities</p>}</div>
            </div>}
          </section>
          <section aria-label="Permissions for entities">
            <h3 className="mb-2 text-sm font-semibold text-slate-900">Permissions for {scope === 'all' ? 'all available entities' : 'selected entities'}</h3>
            <KeyQboAccessLevel label={scope === 'all' ? 'All available entities' : 'Selected entities'} read={read} edit={edit} canEdit={canEdit}
              onRead={() => setRead((current) => !current)} onEdit={() => { setRead(true); setEdit((current) => !current) }} />
          </section>
        </div>
        <div data-dialog-footer className="shrink-0 border-t border-slate-200 bg-slate-50 px-6 py-3">
          <div aria-label="Key setup summary" className="mb-3 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-3"><p><span className="text-slate-500">Entities</span><span className="ml-2 font-semibold text-slate-800">{scope === 'all' ? `All ${companies.length} current entities` : `${companyIds.length} selected`}</span></p><p><span className="text-slate-500">Actions</span><span className="ml-2 font-semibold text-slate-800">{read ? edit ? 'Read and Edit' : 'Read' : 'None selected'}</span></p><p><span className="text-slate-500">Expires</span><span className="ml-2 font-semibold text-slate-800">{expiryChoice === 'never' ? 'Until revoked' : expiresOn || 'Choose date'}</span></p></div>
          <div className="flex justify-end"><button type="submit" data-modal-primary aria-label="Create service key" disabled={busy || !canSubmit} className="icon-first-action rounded-lg bg-hq-teal px-3 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-50"><Check aria-hidden="true" className="h-4 w-4" /><span className="icon-first-label">{busy ? 'Creating…' : 'Create service key'}</span></button></div>
        </div>
      </form>
    </dialog>
    <ConfirmDangerModal open={discardOpen} title="Discard this service key?" description="Your setup has not been saved." confirmLabel="Discard changes" cancelLabel="Keep editing" onCancel={() => setDiscardOpen(false)} onConfirm={onCancel} />
  </>
}
