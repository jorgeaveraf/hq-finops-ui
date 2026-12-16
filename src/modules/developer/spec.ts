export type DeveloperSpec = {
  paths: Record<string, Record<string, { parameters?: Array<{ name: string; in: string }>; [key: string]: unknown }>>
  'x-finops-environments'?: Array<'sandbox' | 'prod'>
  [key: string]: unknown
}

// Keep Swagger's operation identity stable while the selected company changes.
export const EXPLORER_COMPANY_ID = '00000000-0000-0000-0000-000000000000'

export function operationUsesSelectedCompany(path: string): boolean {
  return path.includes('{client_id}') || path.includes(EXPLORER_COMPANY_ID) || path === '/auth/connect'
}

export function selectedCompanyRequestUrl(url: string, companyId: string): string {
  if (!url.includes(EXPLORER_COMPANY_ID)) return url
  if (!companyId) throw new Error('Choose a company before testing this operation')
  return url.replaceAll(EXPLORER_COMPANY_ID, companyId)
}

function isSelectedContextParameter(path: string, parameter: { name: string; in: string }): boolean {
  if (parameter.in === 'path' && parameter.name === 'client_id') return true
  if (parameter.in !== 'query') return false
  if (path === '/auth/connect') return parameter.name === 'client_id' || parameter.name === 'env'
  if (path.startsWith('/qbo/') || path.includes('/credentials')) return parameter.name === 'environment'
  return path === '/clients' && parameter.name === 'env'
}

export function selectedCompanySpec(schema: DeveloperSpec, companyId: string): DeveloperSpec {
  if (!companyId) return schema
  const paths: DeveloperSpec['paths'] = {}
  for (const [path, methods] of Object.entries(schema.paths)) {
    const selectedPath = path.replace('{client_id}', companyId)
    paths[selectedPath] = Object.fromEntries(Object.entries(methods)
      .map(([method, operation]) => [method, {
        ...operation,
        parameters: operation.parameters?.filter((parameter) => !isSelectedContextParameter(path, parameter)),
      }]))
  }
  return { ...schema, paths }
}

export function applyDeveloperSelection(request: { url: string; method?: string; headers?: Record<string, string> },
  apiKey: string, environment: 'sandbox' | 'prod', companyId: string) {
  const url = new URL(request.url, window.location.origin)
  if (url.origin !== window.location.origin || !url.pathname.startsWith('/automations/api/developer/proxy/')
    || request.method?.toUpperCase() !== 'GET') throw new Error('This operation cannot be executed from this view')
  if (!apiKey || /\s/.test(apiKey)) throw new Error('Enter a valid API key before testing')
  if (/^\/automations\/api\/developer\/proxy\/qbo\/[0-9a-f-]{36}\//i.test(url.pathname)) url.searchParams.set('environment', environment)
  else if (url.pathname === '/automations/api/developer/proxy/auth/connect') {
    if (!companyId) throw new Error('Choose a company before starting a connection')
    url.searchParams.set('client_id', companyId)
    url.searchParams.set('env', environment)
  }
  else if (url.pathname === '/automations/api/developer/proxy/clients') url.searchParams.set('env', environment)
  else if (url.pathname.endsWith('/credentials')) url.searchParams.set('environment', environment)
  return { ...request, url: url.toString(), headers: { ...request.headers, 'X-API-Key': apiKey } }
}

export function applyDeveloperOAuthSelection(request: { url: string; method?: string; headers?: Record<string, string> },
  environment: 'sandbox' | 'prod', companyId: string, csrfToken: string | null) {
  const url = new URL(request.url, window.location.origin)
  const method = request.method?.toUpperCase()
  if (url.origin !== window.location.origin || !url.pathname.startsWith('/automations/api/developer/oauth-proxy/')
    || !['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method || ''))
    throw new Error('This operation cannot be executed from this view')
  if (/^\/automations\/api\/developer\/oauth-proxy\/qbo\/[0-9a-f-]{36}\//i.test(url.pathname))
    url.searchParams.set('environment', environment)
  else if (url.pathname === '/automations/api/developer/oauth-proxy/auth/connect') {
    if (!companyId) throw new Error('Choose a company before starting a connection')
    url.searchParams.set('client_id', companyId)
    url.searchParams.set('env', environment)
  }
  else if (url.pathname === '/automations/api/developer/oauth-proxy/clients' && method === 'GET')
    url.searchParams.set('env', environment)
  else if (url.pathname.includes('/credentials')) url.searchParams.set('environment', environment)
  const needsCsrf = method !== 'GET' || url.pathname.endsWith('/auth/connect')
  if (needsCsrf && !csrfToken) throw new Error('The FinOps session is unavailable')
  const headers = { ...request.headers }
  delete headers['X-API-Key']
  delete headers.Authorization
  if (needsCsrf && csrfToken) headers['X-CSRF-Token'] = csrfToken
  return { ...request, url: url.toString(), headers }
}
