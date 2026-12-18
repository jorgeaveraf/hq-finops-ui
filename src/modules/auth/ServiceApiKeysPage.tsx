import { useEffect, useRef, useState } from 'react'
import { Check, Copy, KeyRound, Plus, RotateCw, ShieldAlert, Trash2, X } from 'lucide-react'
import { apiRequest } from '../../api/finopsApi'
import { Button } from '../../components/Button'
import { ConfirmDangerModal } from '../../components/ConfirmDangerModal'
import { ServiceApiKeyCreate } from './ServiceApiKeyCreate'
import { permissionName } from './accessLabels'

type Scope = { operation: string; client_id: string; environment: 'sandbox' | 'prod' }
type ServiceKey = {
  id: string; name: string; status: string; secret_suffix: string | null
  created_at: string; expires_at: string | null; last_used_at: string | null; revoked_at: string | null
  replaces_key_id: string | null; grants: Scope[]
}
type Catalog = { companies: { id: string; name: string; client_group: string | null; client_group_display_name?: string | null; can_edit: boolean }[] }
type IssuedKey = ServiceKey & { secret: string }
type PendingAction = { kind: 'replace' | 'revoke'; key: ServiceKey } | null

const dateLabel = (value: string | null) => value ? new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Never'
const keyState = (key: ServiceKey) => key.revoked_at || key.status === 'revoked' ? 'Revoked'
  : key.expires_at && new Date(key.expires_at).getTime() <= Date.now() ? 'Expired'
    : key.status === 'active' ? 'Active' : 'Unavailable'
const errorText = (cause: unknown) => cause instanceof Error ? cause.message : 'Request failed'
const environmentLabel = (value: 'sandbox' | 'prod') => value === 'prod' ? 'Production' : 'Sandbox'

export function ServiceApiKeysPage() {
  const [keys, setKeys] = useState<ServiceKey[]>([])
  const [catalog, setCatalog] = useState<Catalog>({ companies: [] })
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [issued, setIssued] = useState<IssuedKey | null>(null)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [pending, setPending] = useState<PendingAction>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)

  const refresh = async () => {
    const [listed, available] = await Promise.all([
      apiRequest<ServiceKey[]>('/access/service-keys'),
      apiRequest<Catalog>('/access/service-keys/catalog'),
    ])
    setKeys(listed)
    setCatalog(available)
  }
  useEffect(() => {
    let active = true
    void Promise.all([apiRequest<ServiceKey[]>('/access/service-keys'), apiRequest<Catalog>('/access/service-keys/catalog')])
      .then(([listed, available]) => { if (active) { setKeys(listed); setCatalog(available) } })
      .catch((cause) => { if (active) setError(errorText(cause)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (issued && !dialog.open) dialog.showModal()
    if (!issued && dialog.open) dialog.close()
  }, [issued])

  const closeDialog = () => {
    if (busy) return
    setCreateOpen(false); setIssued(null); setCopyState('idle'); setError(null)
  }
  const run = async (action: () => Promise<IssuedKey | ServiceKey>, success: string) => {
    setBusy(true); setError(null); setNotice(null)
    try {
      const result = await action()
      if ('secret' in result && result.secret) { setIssued(result as IssuedKey); setCopyState('idle'); setCreateOpen(false) }
      else setNotice(success)
      setPending(null)
      await refresh()
    } catch (cause) { setPending(null); setError(errorText(cause)) }
    finally { setBusy(false) }
  }
  const confirmPending = () => {
    if (!pending) return
    const { kind, key } = pending
    if (kind === 'replace') void run(() => apiRequest<IssuedKey>(`/access/service-keys/${key.id}/replace`, {
      method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() },
    }), 'Replacement issued.')
    else void run(() => apiRequest<ServiceKey>(`/access/service-keys/${key.id}/revoke`, { method: 'POST' }), 'Service key revoked.')
  }
  const copyIssued = async () => {
    if (!issued) return
    try { await navigator.clipboard.writeText(issued.secret); setCopyState('copied') }
    catch { setCopyState('failed') }
  }

  const activeKeys = keys.filter((key) => keyState(key) === 'Active')
  const historicalKeys = keys.filter((key) => keyState(key) !== 'Active')
  const companyName = (id: string) => catalog.companies.find((company) => company.id === id)?.name || `Entity ${id.slice(0, 8)}`
  const keyRow = (key: ServiceKey) => {
    const state = keyState(key)
    const companyCount = new Set(key.grants.map((grant) => grant.client_id)).size
    const actionCount = new Set(key.grants.map((grant) => grant.operation)).size
    const byCompany = [...new Set(key.grants.map((grant) => grant.client_id))]
    return <li key={key.id} className="border-t border-slate-100 first:border-t-0">
      <div className="grid gap-3 px-5 py-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_9rem_auto] lg:items-center">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-hq-teal"><KeyRound size={18} /></span>
          <div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-950" title={key.name}>{key.name}</p>
            <p className="mt-0.5 truncate font-mono text-xs text-slate-600">{key.secret_suffix ? `••••${key.secret_suffix}` : 'Suffix unavailable'}</p></div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600"><span className={`rounded-full px-2.5 py-1 font-semibold ${state === 'Active' ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>{state}</span>
          <span>{companyCount} {companyCount === 1 ? 'entity' : 'entities'} · {actionCount} {actionCount === 1 ? 'action' : 'actions'}</span></div>
        <p className="text-xs text-slate-600"><span className="text-slate-500 lg:sr-only">Last used: </span>{dateLabel(key.last_used_at)}</p>
        {state === 'Active' && <div className="flex flex-wrap gap-2 lg:justify-end">
          <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => setPending({ kind: 'replace', key })} icon={<RotateCw size={15} />}>Replace</Button>
          <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => setPending({ kind: 'revoke', key })} className="text-rose-700 hover:border-rose-300 hover:bg-rose-50" icon={<Trash2 size={15} />}>Revoke</Button>
        </div>}
      </div>
      <details className="border-t border-slate-100 bg-slate-50/40 px-5 py-3 text-sm"><summary className="cursor-pointer font-medium text-hq-teal hover:underline">View access and key details</summary>
        <div className="mt-4 grid gap-5 sm:grid-cols-[minmax(0,1fr)_11rem]"><div className="space-y-4">{byCompany.map((id) =>
          <div key={id}><p className="font-semibold text-slate-900">{companyName(id)}</p><ul className="mt-1 space-y-1 text-xs text-slate-600">{key.grants.filter((grant) => grant.client_id === id).map((grant) =>
            <li key={`${grant.operation}:${grant.environment}`}>{permissionName(grant.operation)} <span className="font-mono text-slate-500">({grant.operation})</span></li>)}</ul></div>)}</div>
          <dl className="space-y-3 text-xs"><div><dt className="text-slate-500">Environment</dt><dd className="mt-0.5 font-medium text-slate-900">{environmentLabel(key.grants[0]?.environment || 'prod')}</dd></div>
            <div><dt className="text-slate-500">Created</dt><dd className="mt-0.5 font-medium text-slate-900">{dateLabel(key.created_at)}</dd></div>
            <div><dt className="text-slate-500">Expires</dt><dd className="mt-0.5 font-medium text-slate-900">{key.expires_at ? dateLabel(key.expires_at) : 'Until revoked'}</dd></div></dl></div>
        {key.replaces_key_id && <p className="mt-4 text-xs text-amber-800">Replacement for an earlier key. Revoke the earlier key only after the integration has switched successfully.</p>}
      </details>
    </li>
  }

  return <div className="access-view mx-auto max-w-6xl space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-2xl font-semibold text-slate-950">Service API keys</h1>
      <p className="mt-1 max-w-2xl text-sm text-slate-600">Organization credentials for approved integrations.</p></div>
      {!loading && keys.length > 0 && <Button type="button" onClick={() => { setError(null); setNotice(null); setCreateOpen(true) }} icon={<Plus size={17} />}>Create service key</Button>}</header>
    {error && !createOpen && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
    {notice && <p role="status" className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
    <section aria-label="Service credentials" className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-4"><h2 className="font-semibold text-slate-900">Service credentials</h2>{!loading && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{keys.length}</span>}</div>
      {loading ? <p role="status" className="p-5 text-sm text-slate-600">Loading service keys…</p>
        : keys.length === 0 ? <div className="px-6 py-14 text-center"><span aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 text-hq-teal"><KeyRound size={22} /></span>
          <h3 className="mt-4 font-semibold text-slate-950">No service keys yet</h3>
          <Button type="button" className="mt-5" onClick={() => { setError(null); setNotice(null); setCreateOpen(true) }} icon={<Plus size={16} />}>Create service key</Button></div>
          : <><div aria-hidden="true" className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_9rem_auto] gap-3 border-b border-slate-100 bg-slate-50 px-5 py-2.5 text-xs font-medium text-slate-500 lg:grid"><span>Credential</span><span>Access</span><span>Last used</span><span>Actions</span></div>
            <ul>{activeKeys.map(keyRow)}</ul>{historicalKeys.length > 0 && <div className="border-t border-slate-200"><p className="bg-slate-50 px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Past keys</p><ul>{historicalKeys.map(keyRow)}</ul></div>}</>}
    </section>
    <dialog ref={dialogRef} aria-modal="true" aria-label="New service key secret" onCancel={(event) => { event.preventDefault(); closeDialog() }} className={`fixed left-1/2 top-1/2 m-0 max-h-[90dvh] w-[calc(100%-2rem)] ${issued ? 'max-w-xl' : 'max-w-4xl'} -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/60 backdrop:backdrop-blur-sm`}>
      {issued ? <div className="p-6"><div className="flex items-start justify-between gap-4"><div><h2 className="text-xl font-semibold text-slate-950">Service key created</h2><p className="mt-1 text-sm text-slate-600">{issued.name}</p></div><button type="button" aria-label="Close" disabled={busy} onClick={closeDialog} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><X size={18} /></button></div>
        <div role="note" className="mt-5 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><ShieldAlert className="mt-0.5 shrink-0" size={19} /><div><p className="font-semibold">Shown only once</p><p className="mt-1">Copy this key to your approved secret store. Do not put it in code or logs.</p></div></div>
        <p className="mt-5 text-sm font-semibold text-slate-900">API key</p><div className="mt-2 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center"><code className="min-w-0 flex-1 select-all break-all text-sm">{issued.secret}</code><Button type="button" variant="secondary" onClick={() => void copyIssued()} icon={copyState === 'copied' ? <Check size={16} /> : <Copy size={16} />}>{copyState === 'copied' ? 'Copied' : 'Copy key'}</Button></div>
        {copyState === 'failed' && <p role="alert" className="mt-2 text-sm text-rose-700">Copy failed. Select the key above and copy it manually.</p>}
        {issued.replaces_key_id && <p className="mt-4 text-sm text-slate-600">The previous key remains active. Test this replacement before revoking the old one.</p>}
        <div className="mt-6 flex justify-end border-t border-slate-200 pt-4"><Button type="button" onClick={closeDialog}>Done</Button></div></div>
        : null}
    </dialog>
    {createOpen && <ServiceApiKeyCreate companies={catalog.companies ?? []}
      onCancel={() => setCreateOpen(false)} onCreated={(key) => { setIssued(key); setCreateOpen(false); void refresh() }} />}
    <ConfirmDangerModal open={Boolean(pending)} title={pending?.kind === 'replace' ? 'Issue replacement key?' : 'Revoke service key?'}
      description={pending?.kind === 'replace' ? `A new key with the same permissions will be issued for ${pending.key.name}. The current key stays active until you revoke it.` : `${pending?.key.name || 'This key'} will stop working immediately. Any integration using it will lose access.`}
      confirmLabel={pending?.kind === 'replace' ? 'Issue replacement' : 'Revoke key'} confirmingLabel={pending?.kind === 'replace' ? 'Issuing…' : 'Revoking…'} danger={pending?.kind === 'revoke'} isConfirming={busy} onCancel={() => setPending(null)} onConfirm={confirmPending} />
  </div>
}
