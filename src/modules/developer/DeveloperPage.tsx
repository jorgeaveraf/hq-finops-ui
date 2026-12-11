import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import SwaggerUI from 'swagger-ui-react'
import 'swagger-ui-react/swagger-ui.css'
import { apiRequest } from '../../api/finopsApi'
import { listClients } from '../qbo/api/qboGatewayClient'
import type { QboClient } from '../qbo/api/qboGatewayClient'
import { applyDeveloperSelection, selectedCompanySpec } from './spec'
import type { DeveloperSpec } from './spec'

export function DeveloperPage() {
  const [schema, setSchema] = useState<DeveloperSpec | null>(null)
  const [clients, setClients] = useState<QboClient[]>([])
  const [companyId, setCompanyId] = useState('')
  const [environment, setEnvironment] = useState<'sandbox' | 'prod'>('sandbox')
  const [apiKey, setApiKey] = useState('')
  const [error, setError] = useState<string | null>(null)
  const keyRef = useRef(apiKey)
  const environmentRef = useRef(environment)
  useEffect(() => { keyRef.current = apiKey }, [apiKey])
  useEffect(() => { environmentRef.current = environment }, [environment])

  useEffect(() => {
    let active = true
    Promise.allSettled([apiRequest<DeveloperSpec>('/developer/openapi'), listClients()]).then(([spec, listed]) => {
      if (!active) return
      if (spec.status === 'fulfilled') {
        setSchema(spec.value)
        setEnvironment(spec.value['x-finops-environments']?.[0] || 'sandbox')
      } else setError('Could not load Gateway documentation. Check the local Gateway and FinOps API.')
      if (listed.status === 'fulfilled') setClients(listed.value.filter((client) => client.status === 'active' && client.source !== 'demo'))
    })
    return () => { active = false }
  }, [])

  const visibleSpec = useMemo(() => schema && selectedCompanySpec(schema, companyId), [schema, companyId])
  const intercept = useCallback((request: Record<string, unknown>) =>
    applyDeveloperSelection(request as { url: string; method?: string; headers?: Record<string, string> },
      keyRef.current, environmentRef.current), [])

  return <section className="mx-auto max-w-7xl space-y-6">
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-hq-teal">Developer tools</p>
      <h1 className="mt-1 text-2xl font-semibold text-slate-900">QBO Gateway explorer</h1>
      <p className="mt-2 text-sm text-slate-600">Explore the Gateway's Swagger documentation and test eligible reads with your own API key. The Gateway decides every permission.</p>
    </div>
    <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-3">
      <label className="text-sm font-medium text-slate-700">Company
        <select aria-label="Company" value={companyId} onChange={(event) => setCompanyId(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
          <option value="">Choose a company</option>
          {clients.map((client) => <option key={client.id} value={client.id}>{client.display_name || client.name}</option>)}
        </select>
      </label>
      <label className="text-sm font-medium text-slate-700">Environment
        <select aria-label="Environment" value={environment} onChange={(event) => setEnvironment(event.target.value as 'sandbox' | 'prod')} className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
          {(schema?.['x-finops-environments'] || ['sandbox']).map((value) => <option key={value} value={value}>{value === 'prod' ? 'Production' : 'Sandbox'}</option>)}
        </select>
      </label>
      <label className="text-sm font-medium text-slate-700">API key for this view
        <input aria-label="API key for this view" type="password" autoComplete="off" spellCheck={false} value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="Paste a managed API key" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2" />
      </label>
      <p className="text-xs text-slate-500 md:col-span-3">The key stays in this page's memory and is sent only as a header for a test. Company-specific operations appear after you choose a company. Only approved reads can execute.</p>
    </div>
    {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    {visibleSpec && <div className="min-w-0 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <SwaggerUI key={`${companyId}:${environment}`} spec={visibleSpec} requestInterceptor={intercept}
        supportedSubmitMethods={['get']} persistAuthorization={false} showMutatedRequest={false}
        requestSnippetsEnabled={false} withCredentials={true} {...{ validatorUrl: null }} />
    </div>}
  </section>
}
