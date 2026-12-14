import type { ComponentType } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import SwaggerUI from 'swagger-ui-react'
import { LoaderCircle, PlugZap, Search, X } from 'lucide-react'
import 'swagger-ui-react/swagger-ui.css'
import './developer-swagger.css'
import { apiRequest, getCsrfToken } from '../../api/finopsApi'
import { useAuth } from '../auth/useAuth'
import { listClients } from '../qbo/api/qboGatewayClient'
import type { QboClient } from '../qbo/api/qboGatewayClient'
import { createExpansionPlugin } from './expansion'
import { CompanyPicker } from './CompanyPicker'
import { McpConnectDialog } from './McpConnectDialog'
import { applyDeveloperOAuthSelection, applyDeveloperSelection, selectedCompanySpec } from './spec'
import type { DeveloperSpec } from './spec'

function OperationsLoading({ message = 'Loading operations…' }: { message?: string }) {
  return <div role="status" className="flex min-h-52 items-center justify-center gap-3 text-sm text-slate-600">
    <LoaderCircle aria-hidden="true" className="h-5 w-5 animate-spin text-hq-teal motion-reduce:animate-none" />
    <span>{message}</span>
  </div>
}

const disclosurePlugin = () => ({ wrapComponents: {
  modelExample: (Original: ComponentType<Record<string, unknown>>) => function ExampleDisclosure(props: Record<string, unknown>) {
    return <details className="api-schema-disclosure"><summary>Example and schema</summary><Original {...props} /></details>
  },
} })

type SwaggerLayout = { layoutActions: { show: (key: string[], shown: boolean) => void } }

function SwaggerReference({ spec, intercept, canExecute, mode }: {
  spec: DeveloperSpec
  intercept: (request: Record<string, unknown>) => Record<string, unknown>
  canExecute: boolean
  mode: 'api-key' | 'oauth'
}) {
  const [query, setQuery] = useState('')
  const systemRef = useRef<SwaggerLayout | null>(null)
  const expanded = useRef(new Map<string, boolean>())
  const [, refreshExpansion] = useState(0)
  const expansionPlugin = useMemo(() => createExpansionPlugin(expanded.current, () => refreshExpansion((value) => value + 1)), [])
  const setAllExpanded = (shown: boolean) => {
    for (const tag of visibleTags) systemRef.current?.layoutActions.show(['operations-tag', tag], shown)
  }
  const filteredSpec = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return spec
    return { ...spec, paths: Object.fromEntries(Object.entries(spec.paths).flatMap(([path, methods]) => {
      const matches = Object.fromEntries(Object.entries(methods).filter(([method, operation]) =>
        `${method} ${path} ${operation.summary || ''} ${operation.operationId || ''} ${(operation.tags as string[] || []).join(' ')}`.toLowerCase().includes(term)))
      return Object.keys(matches).length ? [[path, matches]] : []
    })) }
  }, [spec, query])
  const count = Object.values(filteredSpec.paths).reduce((total, methods) => total + Object.keys(methods).length, 0)
  const visibleTags = [...new Set(Object.values(filteredSpec.paths).flatMap((methods) =>
    Object.values(methods).flatMap((operation) => (operation.tags as string[] | undefined) || ['default'])))]
  const allExpanded = visibleTags.length > 0 && visibleTags.every((tag) =>
    expanded.current.get(JSON.stringify(['operations-tag', tag])) ?? Boolean(query.trim()))
  return <section className="api-console" aria-label="API operations">
    <div className="api-console-toolbar">
      <div className="api-console-search"><Search size={17} aria-hidden="true" />
        <input aria-label="Search API operations" placeholder="Search operations, methods or endpoints" value={query}
          onChange={(event) => setQuery(event.target.value)} />
        {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={16} /></button>}
      </div><div className="api-console-actions"><span role="status">{count} {count === 1 ? 'operation' : 'operations'}</span>
        {count > 0 && <button type="button" onClick={() => setAllExpanded(!allExpanded)}>{allExpanded ? 'Collapse all' : 'Expand all'}</button>}
      </div>
    </div>
    {!count ? <div className="api-console-empty"><p>No operations match "{query}".</p><button onClick={() => setQuery('')}>Clear search</button></div>
      : <div className="finops-swagger api-console-engine"><SwaggerUI key={`${mode}:${canExecute}:${Object.keys(spec.paths).join('|')}:${Boolean(query.trim())}`} spec={filteredSpec} requestInterceptor={intercept}
        onComplete={(system) => { systemRef.current = system as unknown as SwaggerLayout }} plugins={[disclosurePlugin, expansionPlugin]} docExpansion={query.trim() ? 'list' : 'none'} filter={false} defaultModelsExpandDepth={-1} defaultModelExpandDepth={0}
        displayRequestDuration={true} supportedSubmitMethods={canExecute ? (mode === 'oauth' ? ['get', 'post', 'put', 'patch', 'delete'] : ['get']) : []} persistAuthorization={false}
        showMutatedRequest={false} requestSnippetsEnabled={false} withCredentials={true} {...{ validatorUrl: null }} /></div>}
  </section>
}

export function DeveloperPage() {
  const { user } = useAuth()
  const [mode, setMode] = useState<'api-key' | 'oauth'>('api-key')
  const [showMcpConnect, setShowMcpConnect] = useState(false)
  const [schema, setSchema] = useState<DeveloperSpec | null>(null)
  const [reference, setReference] = useState<DeveloperSpec | null>(null)
  const [referenceError, setReferenceError] = useState(false)
  const [referenceLoading, setReferenceLoading] = useState(true)
  const [clients, setClients] = useState<QboClient[]>([])
  const [companyId, setCompanyId] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [clientsLoading, setClientsLoading] = useState(true)
  const keyRef = useRef(apiKey)
  useEffect(() => { keyRef.current = apiKey }, [apiKey])

  useEffect(() => {
    let active = true
    setReferenceError(false)
    setReferenceLoading(true)
    const query = companyId ? `?client_id=${encodeURIComponent(companyId)}` : ''
    apiRequest<DeveloperSpec>(`/developer/reference${query}`)
      .then((result) => { if (active) setReference(result) })
      .catch(() => { if (active) setReferenceError(true) })
      .finally(() => { if (active) setReferenceLoading(false) })
    return () => { active = false }
  }, [companyId])

  useEffect(() => {
    let active = true
    listClients().then((listed) => {
      if (!active) return
      setClients(listed.filter((client) => client.status === 'active' && client.source !== 'demo'))
    }).catch(() => { if (active) setError('Could not load companies.') })
      .finally(() => { if (active) setClientsLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (mode !== 'api-key') return
    if (!apiKey.trim()) { setSchema(null); setLoading(false); return }
    let active = true
    const timer = window.setTimeout(() => {
      setLoading(true)
      setSchema(null)
      setError(null)
      const query = companyId ? `?client_id=${encodeURIComponent(companyId)}` : ''
      apiRequest<DeveloperSpec>(`/developer/openapi${query}`, { headers: { 'X-API-Key': apiKey.trim() } })
        .then((result) => { if (active) setSchema(result) })
        .catch((issue) => { if (active) { setSchema(null); setError(issue?.status === 401
          ? 'This API key is invalid or inactive.' : 'Could not load operations for this API key and company.') } })
        .finally(() => { if (active) setLoading(false) })
    }, 350)
    return () => { active = false; window.clearTimeout(timer) }
  }, [apiKey, companyId, mode])

  useEffect(() => {
    if (mode !== 'oauth') return
    let active = true
    setLoading(true)
    setSchema(null)
    setError(null)
    const query = companyId ? `?client_id=${encodeURIComponent(companyId)}` : ''
    apiRequest<DeveloperSpec>(`/developer/oauth${query}`)
      .then((result) => { if (active) setSchema(result) })
      .catch(() => { if (active) setError('Could not load operations for your FinOps access.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [companyId, mode])

  const visibleSpec = useMemo(() => {
    const catalog = mode === 'oauth' ? schema || reference : schema && companyId ? schema : reference
    return catalog && (companyId || mode === 'oauth') ? selectedCompanySpec(catalog, companyId) : catalog
  },
    [schema, reference, companyId, mode])
  const companyOptions = useMemo(() => clients.map((client) => ({ value: client.id, label: client.display_name || client.name }))
    .sort((left, right) => left.label.localeCompare(right.label)), [clients])
  const operationCount = visibleSpec ? Object.values(visibleSpec.paths).reduce((count, methods) => count + Object.keys(methods).length, 0) : 0
  const runtimeEnvironment = schema?.['x-finops-environments']?.[0]
  const intercept = useCallback((request: Record<string, unknown>) => {
    if (!schema || !runtimeEnvironment) throw new Error('Wait for your access to be verified before testing')
    const selected = request as { url: string; method?: string; headers?: Record<string, string> }
    return mode === 'oauth'
      ? applyDeveloperOAuthSelection(selected, runtimeEnvironment, companyId, getCsrfToken())
      : applyDeveloperSelection(selected, keyRef.current, runtimeEnvironment, companyId)
  }, [schema, runtimeEnvironment, companyId, mode])

  const keyStatus = loading ? 'Checking…' : error ? 'Not verified' : schema ? 'Verified' : ''
  const keyInvalid = error === 'This API key is invalid or inactive.'

  return <section className="developer-page mx-auto max-w-7xl space-y-4">
    <div className="developer-sticky-header">
      <div className="developer-heading"><h1 className="text-2xl font-semibold text-slate-900">QBO API Explorer</h1>
        <button type="button" onClick={() => setShowMcpConnect(true)}><PlugZap size={16} aria-hidden="true" />Connect MCP</button></div>

      <section aria-label="Request context" className="developer-context rounded-xl border border-slate-200 bg-white px-4 py-4 sm:px-5">
      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,3fr)]">
        <div className="min-w-0 text-sm font-medium text-slate-700">
          <span className="label mb-1.5 block">Mode</span>
          <div role="group" aria-label="Explorer mode" className="flex min-h-11 gap-1 rounded-xl border border-slate-200 bg-white p-1">
            {(['api-key', 'oauth'] as const).map((option) => <button key={option} type="button"
              aria-pressed={mode === option} onClick={() => {
                setMode(option); setSchema(null); setError(null); setLoading(option === 'oauth' || Boolean(apiKey.trim()))
              }} className={`min-w-0 flex-1 rounded-[10px] px-2 py-1.5 text-xs font-semibold transition-colors ${mode === option
                ? 'bg-hq-teal text-white' : 'text-slate-700 hover:bg-slate-100'}`}>
              {option === 'api-key' ? 'API key' : 'OAuth'}
            </button>)}
          </div>
        </div>
        <CompanyPicker value={companyId} options={companyOptions} onChange={(value) => {
          setCompanyId(value); setSchema(null); setError(null); setLoading(mode === 'oauth' || Boolean(apiKey.trim()))
        }} />
        {mode === 'oauth' ? <div className="block min-w-0 text-sm font-medium text-slate-700">
          <span className="flex min-h-5 items-center justify-between gap-3"><span>FinOps session</span>
            <span role="status" aria-live="polite" className={`text-xs ${error ? 'text-rose-700' : schema ? 'text-emerald-700' : 'text-slate-500'}`}>
              {loading ? 'Checking…' : error ? 'Unavailable' : schema ? 'Ready' : ''}
            </span></span>
          <div className="input-base mt-1.5 flex min-h-11 items-center truncate">{user?.email || 'Signed in'}</div>
        </div> : <label className="block min-w-0 text-sm font-medium text-slate-700">
          <span className="flex min-h-5 items-center justify-between gap-3">
            <span>API key</span>
            <span role="status" aria-live="polite" className={`text-xs font-medium ${error ? 'text-rose-700' : schema ? 'text-emerald-700' : 'text-slate-500'}`}>{keyStatus}</span>
          </span>
          <input aria-label="API key for this view" type="password" autoComplete="off" spellCheck={false} value={apiKey} onChange={(event) => {
            setApiKey(event.target.value); setSchema(null); setError(null); setLoading(Boolean(event.target.value.trim()))
          }} placeholder="Add a key to run requests" aria-invalid={keyInvalid || undefined}
            className={`input-base mt-1.5 min-h-11 w-full focus:border-hq-teal focus:outline-none focus:ring-2 focus:ring-hq-teal/20 ${keyInvalid ? 'border-rose-400' : ''}`} />
        </label>}
      </div>
      <p className="mt-2.5 text-xs text-slate-500">{clientsLoading ? 'Loading companies…' : mode === 'oauth'
        ? companyId ? 'Operations follow your FinOps access for this company.'
          : 'Operations follow your FinOps access. Choose a company for entity-specific requests.' : schema
        ? companyId
          ? 'Showing this key’s permitted operations. Reads and connection links can run here.'
          : 'Key verified. Choose a company to see its permitted operations and run authorized requests.'
        : 'Explore documentation without a key. Add credentials when you are ready to run a request.'}</p>
      </section>
    </div>

    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    {referenceLoading && !visibleSpec && !loading && <OperationsLoading message="Loading the API reference…" />}
    {referenceError && !visibleSpec && !loading && <p role="alert" className="text-sm text-rose-700">Could not load the API reference.</p>}
    {loading && !visibleSpec && <OperationsLoading message={mode === 'oauth' ? 'Checking your permissions…' : 'Checking key permissions…'} />}
    {(!loading || !companyId) && visibleSpec && !operationCount && <p className="developer-page-hint text-sm text-slate-500">No operations are available for this context.</p>}
    {visibleSpec && operationCount > 0 && <SwaggerReference
      spec={visibleSpec} intercept={intercept} mode={mode} canExecute={Boolean(schema && (mode === 'oauth' || companyId) && !loading && !referenceLoading)} />}
    {showMcpConnect && <McpConnectDialog onClose={() => setShowMcpConnect(false)} />}
  </section>
}
