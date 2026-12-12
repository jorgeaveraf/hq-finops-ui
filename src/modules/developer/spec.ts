export type DeveloperSpec = {
  paths: Record<string, Record<string, { parameters?: Array<{ name: string; in: string }>; [key: string]: unknown }>>
  'x-finops-environments'?: Array<'sandbox' | 'prod'>
  [key: string]: unknown
}

function isSelectedContextParameter(path: string, parameter: { name: string; in: string }): boolean {
  if (parameter.in === 'path' && parameter.name === 'client_id') return true
  if (parameter.in !== 'query') return false
  if (path === '/auth/connect') return parameter.name === 'client_id' || parameter.name === 'env'
  if (path.startsWith('/qbo/') || path.endsWith('/credentials')) return parameter.name === 'environment'
  return path === '/clients' && parameter.name === 'env'
}

export function selectedCompanySpec(schema: DeveloperSpec, companyId: string): DeveloperSpec {
  const paths: DeveloperSpec['paths'] = {}
  for (const [path, methods] of Object.entries(schema.paths)) {
    if ((path.includes('{client_id}') || path === '/auth/connect') && !companyId) continue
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
