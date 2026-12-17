import type { ComponentType } from 'react'
import { createContext, lazy, memo, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, LoaderCircle, PlugZap, Search, X } from 'lucide-react'
import 'swagger-ui-react/swagger-ui.css'
import './developer-swagger.css'
import { apiRequest, getCsrfToken } from '../../api/finopsApi'
import { useAuth } from '../auth/useAuth'
import { listClients } from '../qbo/api/qboGatewayClient'
import { createExpansionPlugin } from './expansion'
import { keepResponseInView } from './keepResponseInView'
import { CompanyPicker } from './CompanyPicker'
import { McpConnectDialog } from './McpConnectDialog'
import { explorerSwaggerControls } from './ExplorerSwaggerControls'
import { createOperationResolutionPlugin } from './operationResolution'
import { applyDeveloperOAuthSelection, applyDeveloperSelection, EXPLORER_COMPANY_ID, operationUsesSelectedCompany, selectedCompanyRequestUrl, selectedCompanySpec } from './spec'
import type { DeveloperSpec } from './spec'

function OperationsLoading({ message = 'Loading operations…' }: { message?: string }) {
  return <div role="status" className="flex min-h-52 items-center justify-center gap-3 text-sm text-slate-600">
    <LoaderCircle aria-hidden="true" className="h-5 w-5 animate-spin text-hq-teal motion-reduce:animate-none" />
    <span>{message}</span>
  </div>
}

const StableSwaggerUI = memo(lazy(() => import('swagger-ui-react')))
const submitMethods = {
  oauth: ['get', 'post', 'put', 'patch', 'delete'] as Array<'get' | 'post' | 'put' | 'patch' | 'delete'>,
  'api-key': ['get'] as Array<'get'>,
}

const disclosurePlugin = () => ({ wrapComponents: {
  SyntaxHighlighter: (Original: ComponentType<Record<string, unknown>>) => function ExplorerCode(props: Record<string, unknown>) {
    // A large response otherwise creates thousands of token spans inside a resizing table.
    if (typeof props.children === 'string' && props.children.length >= 32_768) {
      return <pre className="microlight explorer-large-response"><code>{props.children}</code></pre>
    }
    return <Original {...props} />
  },
  modelExample: (Original: ComponentType<Record<string, unknown>>) => function ExampleDisclosure(props: Record<string, unknown>) {
    const [open, setOpen] = useState(false)
    return <details className="api-schema-disclosure" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Example and schema</summary>{open && <Original {...props} />}</details>
  },
} })

type SwaggerLayout = { layoutActions: { show: (key: string[], shown: boolean) => void } }
const ExecutionSlotContext = createContext<{ host: HTMLElement | null; setHost: (host: HTMLElement | null) => void } | null>(null)

function SwaggerReference({ spec, executableSpec, intercept, canExecute, mode, companyId, toolbarHost, onRequireCompany, onUseGlobalOperation }: {
  spec: DeveloperSpec
  executableSpec: DeveloperSpec | null
  intercept: (request: Record<string, unknown>) => Record<string, unknown>
  canExecute: boolean
  mode: 'api-key' | 'oauth'
  companyId: string
  toolbarHost: HTMLElement | null
  onRequireCompany: () => void
  onUseGlobalOperation: () => void
}) {
  const [query, setQuery] = useState('')
  const systemRef = useRef<SwaggerLayout | null>(null)
  const interceptRef = useRef(intercept)
  const companyRef = useRef(companyId)
  const executedCompanies = useRef(new Map<string, string>())
  useLayoutEffect(() => { interceptRef.current = intercept }, [intercept])
  useLayoutEffect(() => { companyRef.current = companyId }, [companyId])
  const stableInterceptor = useCallback((request: Record<string, unknown>) => {
    const result = interceptRef.current(request)
    const selected = request as { url: string; method?: string }
    const path = new URL(selected.url, window.location.origin).pathname
      .replace(/^\/automations\/api\/developer\/(?:oauth-proxy|proxy)/, '')
    executedCompanies.current.set(`${selected.method?.toLowerCase()}:${path}`, companyRef.current)
    return result
  }, [])
  const expanded = useRef(new Map<string, boolean>())
  const [activatedMode, setActivatedMode] = useState<typeof mode | null>(null)
  const sourceSpecRef = useRef<DeveloperSpec>(spec)
  const [, refreshExpansion] = useState(0)
  const expansionPlugin = useMemo(() => createExpansionPlugin(expanded.current, () => refreshExpansion((value) => value + 1)), [])
  const operationResolutionPlugin = useMemo(() => createOperationResolutionPlugin(() => sourceSpecRef.current), [])
  const executablePaths = executableSpec?.paths
  const [permissionStore] = useState(() => {
    let snapshot = { canExecute, executablePaths, needsCompany: !companyId && (mode === 'oauth' || Boolean(executableSpec)) }
    const listeners = new Set<() => void>()
    return {
      subscribe: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener) },
      getSnapshot: () => snapshot,
      set: (next: typeof snapshot) => { snapshot = next; listeners.forEach((listener) => listener()) },
    }
  })
  useLayoutEffect(() => permissionStore.set({ canExecute, executablePaths, needsCompany: !companyId && (mode === 'oauth' || Boolean(executableSpec)) }), [permissionStore, canExecute, executablePaths, companyId, mode, executableSpec])
  const permissionPlugin = useMemo(() => () => ({ wrapComponents: {
    operation: (Original: ComponentType<Record<string, unknown>>) =>
      function PermissionGatedOperation(props: Record<string, unknown>) {
        const operation = props.operation as { get: (key: string) => string; set: (key: string, value: boolean) => unknown }
        const path = operation.get('path')
        const method = operation.get('method')
        const access = useSyncExternalStore(permissionStore.subscribe, permissionStore.getSnapshot)
        const [host, setHost] = useState<HTMLElement | null>(null)
        return <ExecutionSlotContext.Provider value={{ host, setHost }}><Original {...props} operation={operation.set('allowTryItOut',
          (access.needsCompany && operationUsesSelectedCompany(path)) ||
          (access.canExecute && Boolean(access.executablePaths?.[path]?.[method])))} /></ExecutionSlotContext.Provider>
      },
  } }), [permissionStore])
  const [companyStore] = useState(() => {
    let value = companyId
    const listeners = new Set<() => void>()
    return {
      subscribe: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener) },
      getSnapshot: () => value,
      set: (next: string) => { value = next; listeners.forEach((listener) => listener()) },
    }
  })
  useLayoutEffect(() => companyStore.set(companyId), [companyStore, companyId])
  const companyPathPlugin = useMemo(() => () => ({ wrapComponents: {
    OperationSummary: (Original: ComponentType<Record<string, unknown>>) =>
      function SelectedCompanySummary(props: Record<string, unknown>) {
        const executionSlot = useContext(ExecutionSlotContext)
        const selected = useSyncExternalStore(companyStore.subscribe, companyStore.getSnapshot)
        const specPath = props.specPath as { get: (index: number) => string; set: (index: number, value: string) => unknown }
        const operationProps = props.operationProps as { get: (key: string) => unknown; set: (key: string, value: string) => unknown }
        const path = operationProps.get('path') as string
        const usesCompany = operationUsesSelectedCompany(path)
        const operation = operationProps.get('op') as { get: (key: string) => unknown; size?: number } | undefined
        const parameters = operation?.get('parameters') as { size?: number; toArray?: () => Array<{ get: (key: string) => unknown }> } | undefined
        const hasRequestBody = Boolean(operation?.get('requestBody'))
        const noParameters = Boolean(operation?.size) && !parameters?.size && !hasRequestBody
        const optionalFilters = Boolean(parameters?.size) && !hasRequestBody &&
          parameters?.toArray?.().every((parameter) => parameter.get('required') !== true)
        const display = (path: string) => path.replaceAll(EXPLORER_COMPANY_ID, selected || '{client_id}')
        return <><Original {...props} specPath={specPath.set(1, display(specPath.get(1)))}
          operationProps={operationProps.set('path', display(path))} />
          {Boolean(props.isShown) && <div className="api-operation-context" data-finops-company-scope={usesCompany ? 'selected' : 'access'}>
            <div className="api-operation-copy"><span>{usesCompany ? 'Uses the company selected above' : 'Does not use the selected company'}</span>
              {noParameters && <span>No parameters to enter.</span>}
              {optionalFilters && <span>All filters are optional; use the defaults or adjust them.</span>}</div>
            <div className="api-operation-actions" ref={executionSlot?.setHost} />
          </div>}</>
      },
  } }), [companyStore])
  const executionPlacementPlugin = useMemo(() => () => ({ wrapComponents: {
    execute: (Original: ComponentType<Record<string, unknown>>) => function TopExecute(props: Record<string, unknown>) {
      const slot = useContext(ExecutionSlotContext)
      return slot?.host ? createPortal(<Original {...props} />, slot.host) : null
    },
    clear: (Original: ComponentType<Record<string, unknown>>) => function TopClear(props: Record<string, unknown>) {
      const slot = useContext(ExecutionSlotContext)
      return slot?.host ? createPortal(<Original {...props} />, slot.host) : null
    },
  } }), [])
  const responsePathPlugin = useMemo(() => () => ({ wrapComponents: {
    liveResponse: (Original: ComponentType<Record<string, unknown>>) =>
      function SelectedCompanyResponse(props: Record<string, unknown>) {
        const selectors = props.specSelectors as { requestFor: (path: string, method: string) => {
          get: (key: string) => string; set: (key: string, value: string) => unknown
        } }
        const displayRequestFor = (path: string, method: string) => {
          const original = selectors.requestFor(path, method)
          const executedCompany = executedCompanies.current.get(`${method.toLowerCase()}:${path}`)
          return original && executedCompany
            ? original.set('url', selectedCompanyRequestUrl(original.get('url'), executedCompany)) : original
        }
        return <Original {...props} specSelectors={{ ...selectors, requestFor: displayRequestFor }} />
      },
  } }), [])
  const plugins = useMemo(() => [disclosurePlugin, expansionPlugin, operationResolutionPlugin, permissionPlugin, companyPathPlugin, executionPlacementPlugin, responsePathPlugin, explorerSwaggerControls],
    [expansionPlugin, operationResolutionPlugin, permissionPlugin, companyPathPlugin, executionPlacementPlugin, responsePathPlugin])
  const onSwaggerComplete = useCallback((system: unknown) => { systemRef.current = system as SwaggerLayout }, [])
  const setAllExpanded = (shown: boolean) => {
    if (!engineActive) {
      for (const tag of visibleTags) expanded.current.set(JSON.stringify(['operations-tag', tag]), shown)
      setActivatedMode(mode)
      return
    }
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
  useLayoutEffect(() => { sourceSpecRef.current = filteredSpec }, [filteredSpec])
  const count = Object.values(filteredSpec.paths).reduce((total, methods) => total + Object.keys(methods).length, 0)
  const visibleTags = [...new Set(Object.values(filteredSpec.paths).flatMap((methods) =>
    Object.values(methods).flatMap((operation) => (operation.tags as string[] | undefined) || ['default'])))]
  const collapsedTagCount = visibleTags.filter((tag) =>
    !(expanded.current.get(JSON.stringify(['operations-tag', tag])) ?? Boolean(query.trim()))).length
  const anyExpanded = visibleTags.length > 0 && collapsedTagCount < visibleTags.length
  const engineActive = activatedMode === mode || Boolean(query.trim()) || collapsedTagCount < visibleTags.length
  const toolbar = <div className="api-console-toolbar">
      <div className="api-console-search-group"><div className="api-console-search"><Search size={17} aria-hidden="true" />
        <input aria-label="Search API operations" placeholder="Search operations, methods or endpoints" value={query}
          onChange={(event) => setQuery(event.target.value)} />
        {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={16} /></button>}
      </div>{Boolean(query.trim()) && collapsedTagCount > 0 && <div className="api-console-search-hint" role="status">
        <span>Results are hidden in collapsed sections.</span>
      </div>}</div><div className="api-console-actions"><span role="status">{count} {count === 1 ? 'operation' : 'operations'}</span>
        {count > 0 && <button type="button" onClick={() => setAllExpanded(!anyExpanded)}>{anyExpanded ? 'Collapse all' : 'Expand all'}</button>}
      </div>
    </div>
  return <section className="api-console" aria-label="API operations">
    {toolbarHost && createPortal(toolbar, toolbarHost)}
    {!count ? <div className="api-console-empty"><p>No operations match "{query}".</p><button onClick={() => setQuery('')}>Clear search</button></div>
      : <><div className="api-console-index" aria-busy={engineActive}>{[...visibleTags].sort().map((tag) =>
        <button type="button" key={tag} aria-expanded={false} onClick={() => {
          expanded.current.set(JSON.stringify(['operations-tag', tag]), true)
          setActivatedMode(mode)
        }}>{tag.toLowerCase() === 'qbo' ? 'QBO' : tag}<ChevronDown size={17} aria-hidden="true" /></button>)}</div>
      {engineActive && <div className="finops-swagger api-console-engine" onClickCapture={(event) => {
        const tryOut = (event.target as HTMLElement).closest('.try-out__btn:not(.cancel)')
        if (companyId || !tryOut) return
        if (!tryOut.closest('.opblock')?.querySelector('[data-finops-company-scope="selected"]')) {
          onUseGlobalOperation()
          return
        }
        event.preventDefault()
        event.stopPropagation()
        onRequireCompany()
      }}><Suspense fallback={null}><StableSwaggerUI key={`${mode}:${Boolean(query.trim())}`} spec={filteredSpec} requestInterceptor={stableInterceptor}
        onComplete={onSwaggerComplete} plugins={plugins} docExpansion={query.trim() ? 'list' : 'none'} filter={false} defaultModelsExpandDepth={-1} defaultModelExpandDepth={0}
        displayRequestDuration={true} supportedSubmitMethods={submitMethods[mode]} persistAuthorization={false}
        showMutatedRequest={false} requestSnippetsEnabled={false} withCredentials={true} {...{ validatorUrl: null }} /></Suspense></div>}</>}
  </section>
}

export function DeveloperPage() {
  useEffect(keepResponseInView, [])
  const { user } = useAuth()
  const [mode, setMode] = useState<'api-key' | 'oauth'>('oauth')
  const [toolbarHost, setToolbarHost] = useState<HTMLDivElement | null>(null)
  const [showMcpConnect, setShowMcpConnect] = useState(false)
  const [schema, setSchema] = useState<DeveloperSpec | null>(null)
  const [validatedCompanyId, setValidatedCompanyId] = useState<string | null>(null)
  const [reference, setReference] = useState<DeveloperSpec | null>(null)
  const [referenceError, setReferenceError] = useState(false)
  const [referenceLoading, setReferenceLoading] = useState(true)
  const [companyOptions, setCompanyOptions] = useState<Array<{ value: string; label: string }>>([])
  const [companyId, setCompanyId] = useState('')
  const [companyRequired, setCompanyRequired] = useState(false)
  const companyFieldRef = useRef<HTMLDivElement>(null)
  const [apiKey, setApiKey] = useState('')
  const [keyVerified, setKeyVerified] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [clientsLoading, setClientsLoading] = useState(false)
  const [clientsError, setClientsError] = useState(false)
  const companyRequestRef = useRef(0)
  const loadedCompanySourceRef = useRef('')
  const keyRef = useRef(apiKey)
  useEffect(() => { keyRef.current = apiKey }, [apiKey])
  useEffect(() => {
    let active = true
    apiRequest<DeveloperSpec>('/developer/reference')
      .then((result) => { if (active) setReference(result) })
      .catch(() => { if (active) setReferenceError(true) })
      .finally(() => { if (active) setReferenceLoading(false) })
    return () => { active = false }
  }, [])

  const loadCompanies = () => {
    const key = apiKey.trim()
    if (mode === 'api-key' && !key) return
    const source = mode === 'oauth' ? 'oauth' : `key:${key}`
    if (loadedCompanySourceRef.current === source || clientsLoading) return
    const requestId = ++companyRequestRef.current
    setClientsLoading(true)
    setClientsError(false)
    const request = mode === 'oauth'
      ? listClients().then((listed) => listed.filter((client) => client.status === 'active' && client.source !== 'demo')
        .map((client) => ({ value: client.id, label: client.display_name || client.name })))
      : apiRequest<Array<{ id: string; name: string }>>('/developer/proxy/qbo/accessible-clients',
        { headers: { 'X-API-Key': key } }).then((listed) => listed.map((client) => ({ value: client.id, label: client.name })))
    request.then((listed) => {
      if (requestId !== companyRequestRef.current) return
      setCompanyOptions(listed.sort((left, right) => left.label.localeCompare(right.label)))
      loadedCompanySourceRef.current = source
    }).catch((issue) => {
      if (requestId !== companyRequestRef.current) return
      if (mode === 'api-key' && issue?.status === 401) {
        setKeyVerified(false); setSchema(null); setValidatedCompanyId(null); setError('invalid-api-key'); resetCompanies()
      } else setClientsError(true)
    })
      .finally(() => { if (requestId === companyRequestRef.current) setClientsLoading(false) })
  }
  const resetCompanies = () => {
    companyRequestRef.current += 1
    loadedCompanySourceRef.current = ''
    setCompanyOptions([])
    setClientsLoading(false)
    setClientsError(false)
    setCompanyId('')
  }

  useEffect(() => {
    if (mode !== 'api-key') return
    if (!apiKey.trim()) return
    let active = true
    const timer = window.setTimeout(() => {
      setLoading(true)
      setError(null)
      const query = companyId ? `?client_id=${encodeURIComponent(companyId)}` : ''
      apiRequest<DeveloperSpec>(`/developer/openapi${query}`, { headers: { 'X-API-Key': apiKey.trim() } })
        .then((result) => { if (active) { setSchema(result); setValidatedCompanyId(companyId); setKeyVerified(true) } })
        .catch((issue) => { if (active) {
          setSchema(null); setValidatedCompanyId(null)
          if (issue?.status === 401) { setKeyVerified(false); resetCompanies() }
          setError(issue?.status === 401 ? 'invalid-api-key' : 'Could not load operations for this API key and company.')
        } })
        .finally(() => { if (active) setLoading(false) })
    }, companyId ? 0 : 350)
    return () => { active = false; window.clearTimeout(timer) }
  }, [apiKey, companyId, mode])

  useEffect(() => {
    if (mode !== 'oauth') return
    let active = true
    const query = companyId ? `?client_id=${encodeURIComponent(companyId)}` : ''
    apiRequest<DeveloperSpec>(`/developer/oauth${query}`)
      .then((result) => { if (active) { setSchema(result); setValidatedCompanyId(companyId) } })
      .catch(() => { if (active) { setValidatedCompanyId(null); setError('Could not load operations for your FinOps access.') } })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [companyId, mode])

  const visibleSpec = useMemo(() => reference && selectedCompanySpec({ ...reference,
    servers: [{ url: mode === 'oauth' ? '/automations/api/developer/oauth-proxy' : '/automations/api/developer/proxy' }],
  }, EXPLORER_COMPANY_ID), [reference, mode])
  const executableSpec = useMemo(() => schema && selectedCompanySpec(schema, EXPLORER_COMPANY_ID), [schema])
  const operationCount = visibleSpec ? Object.values(visibleSpec.paths).reduce((count, methods) => count + Object.keys(methods).length, 0) : 0
  const runtimeEnvironment = schema?.['x-finops-environments']?.[0]
  const intercept = useCallback((request: Record<string, unknown>) => {
    if (!schema || !runtimeEnvironment || validatedCompanyId !== companyId || loading)
      throw new Error('Wait for your access to be verified before testing')
    const selected = request as { url: string; method?: string; headers?: Record<string, string> }
    const currentRequest = { ...selected, url: selectedCompanyRequestUrl(selected.url, companyId) }
    return mode === 'oauth'
      ? applyDeveloperOAuthSelection(currentRequest, runtimeEnvironment, companyId, getCsrfToken())
      : applyDeveloperSelection(currentRequest, keyRef.current, runtimeEnvironment, companyId)
  }, [schema, runtimeEnvironment, companyId, mode, validatedCompanyId, loading])

  const keyInvalid = error === 'invalid-api-key'
  const keyStatus = keyInvalid ? 'Check API key' : keyVerified ? 'Ready' : loading ? 'Checking…' : error ? 'Could not verify' : ''

  return <section className="developer-page space-y-4">
    <div className="developer-sticky-header">
      <div className="developer-heading"><h1 className="text-2xl font-semibold text-slate-900">QBO API Explorer</h1>
        <button type="button" className="developer-mcp-trigger icon-first-action bg-hq-teal" aria-label="Connect MCP" title="Connect MCP" onClick={() => setShowMcpConnect(true)}><PlugZap size={18} aria-hidden="true" /><span className="icon-first-label">Connect MCP</span></button></div>

      <section aria-label="Request context" className="developer-context rounded-xl border border-slate-200 bg-white px-4 py-4 sm:px-5">
      <div className="grid max-w-[100rem] items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 text-sm font-medium text-slate-700">
          <span className="label mb-1.5 block">Mode</span>
          <div role="group" aria-label="Explorer mode" className="flex min-h-11 gap-1 rounded-xl border border-slate-200 bg-white p-1">
            {(['oauth', 'api-key'] as const).map((option) => <button key={option} type="button"
              aria-pressed={mode === option} onClick={() => {
                if (option === mode) return
                setMode(option); setSchema(null); setValidatedCompanyId(null); setKeyVerified(false); setError(null); setLoading(option === 'oauth' || Boolean(apiKey.trim()))
                resetCompanies(); setCompanyRequired(false)
              }} className={`min-w-0 flex-1 rounded-[10px] px-2 py-1.5 text-xs font-semibold transition-colors ${mode === option
                ? 'bg-hq-teal text-white' : 'text-slate-700 hover:bg-slate-100 hover:text-hq-teal'}`}>
              {option === 'api-key' ? 'API key' : 'OAuth'}
            </button>)}
          </div>
        </div>
        {mode === 'oauth' ? <div className="block min-w-0 text-sm font-medium text-slate-700">
          <span className="label mb-1.5 block">FinOps session</span>
          <div className="developer-session-identity flex min-h-11 items-center truncate" aria-label={`Signed in as ${user?.email || 'FinOps user'}`}>
            <span className="developer-session-dot" aria-hidden="true" />{user?.email || 'Signed in'}
          </div>
        </div> : <label className="block min-w-0 text-sm font-medium text-slate-700">
          <span className="flex min-h-5 items-center justify-between gap-3">
            <span>API key</span>
            <span role="status" aria-live="polite" className={`text-xs font-medium ${error ? 'text-rose-700' : schema ? 'text-emerald-700' : 'text-slate-500'}`}>{keyStatus}</span>
          </span>
          <input aria-label="API key for this view" type="password" autoComplete="off" spellCheck={false} value={apiKey} onChange={(event) => {
            setApiKey(event.target.value); setSchema(null); setValidatedCompanyId(null); setKeyVerified(false); setError(null); setLoading(Boolean(event.target.value.trim()))
            resetCompanies(); setCompanyRequired(false)
          }} placeholder="Add a key to run requests" aria-invalid={keyInvalid || undefined}
            className={`input-base mt-1.5 min-h-11 w-full focus:border-hq-teal focus:outline-none focus:ring-2 focus:ring-hq-teal/20 ${keyInvalid ? 'border-rose-400' : ''}`} />
        </label>}
        <div ref={companyFieldRef} className="min-w-0"><CompanyPicker value={companyId} options={companyOptions} loading={clientsLoading} error={clientsError} requiredError={companyRequired && !companyId}
          errorMessageId="developer-company-message"
          disabled={mode === 'api-key' && !keyVerified} disabledMessage={!apiKey.trim() ? 'Enter an API key first' : keyInvalid ? 'Enter a valid API key' : loading ? 'Checking API key…' : 'Verify API key first'} onOpen={loadCompanies} onChange={(value) => {
          if (value !== companyId) { setCompanyId(value); setCompanyRequired(false); setError(null); setLoading(true) }
        }} /></div>
      </div>
      <p id="developer-company-message" role={companyRequired && !companyId ? 'alert' : undefined}
        className={`mt-2.5 min-h-4 text-xs ${companyRequired && !companyId ? 'text-right font-medium text-rose-600' : 'text-slate-500'}`}>
        {companyRequired && !companyId ? 'Choose a company before trying this operation.' : mode === 'oauth'
          ? 'Browse all operations. Testing follows your FinOps permissions.'
          : 'Browse all operations. Add a key to test permitted requests; some require a company.'}</p>
      </section>
      <div ref={setToolbarHost} />
    </div>

    {error && !keyInvalid && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    {referenceLoading && !visibleSpec && !loading && <OperationsLoading message="Loading the API reference…" />}
    {referenceError && !visibleSpec && !loading && <p role="alert" className="text-sm text-rose-700">Could not load the API reference.</p>}
    {loading && !visibleSpec && <OperationsLoading message={mode === 'oauth' ? 'Checking your permissions…' : 'Checking key permissions…'} />}
    {(!loading || !companyId) && visibleSpec && !operationCount && <p className="developer-page-hint text-sm text-slate-500">No operations are available for this context.</p>}
    {visibleSpec && operationCount > 0 && <SwaggerReference
      spec={visibleSpec} executableSpec={executableSpec} intercept={intercept} mode={mode} companyId={companyId}
      toolbarHost={toolbarHost}
      onRequireCompany={() => {
        setCompanyRequired(true)
        loadCompanies()
        requestAnimationFrame(() => {
          companyFieldRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          companyFieldRef.current?.querySelector('button')?.focus({ preventScroll: true })
        })
      }}
      onUseGlobalOperation={() => setCompanyRequired(false)}
      canExecute={Boolean(schema && validatedCompanyId === companyId && (mode === 'oauth' || keyVerified) && !loading && !referenceLoading)} />}
    {showMcpConnect && <McpConnectDialog onClose={() => setShowMcpConnect(false)} />}
  </section>
}
