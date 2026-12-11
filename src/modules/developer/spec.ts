export type DeveloperSpec = {
  paths: Record<string, Record<string, { parameters?: Array<{ name: string; in: string }>; [key: string]: unknown }>>
  'x-finops-environments'?: Array<'sandbox' | 'prod'>
  [key: string]: unknown
}

export function selectedCompanySpec(schema: DeveloperSpec, companyId: string): DeveloperSpec {
  const paths: DeveloperSpec['paths'] = {}
  for (const [path, methods] of Object.entries(schema.paths)) {
    if (path.includes('{client_id}') && !companyId) continue
    const selectedPath = path.replace('{client_id}', companyId)
    paths[selectedPath] = Object.fromEntries(Object.entries(methods).filter(([method]) => method === 'get')
      .map(([method, operation]) => [method, {
        ...operation,
        parameters: operation.parameters?.filter((parameter) => parameter.name !== 'client_id' || parameter.in !== 'path'),
      }]))
  }
  return { ...schema, paths }
}

export function applyDeveloperSelection(request: { url: string; method?: string; headers?: Record<string, string> },
  apiKey: string, environment: 'sandbox' | 'prod') {
  const url = new URL(request.url, window.location.origin)
  if (url.origin !== window.location.origin || !url.pathname.startsWith('/automations/api/developer/proxy/')
    || request.method?.toUpperCase() !== 'GET') throw new Error('Only Gateway reads are available here')
  if (!apiKey || /\s/.test(apiKey)) throw new Error('Enter a valid API key before testing')
  if (url.pathname.startsWith('/automations/api/developer/proxy/qbo/')) url.searchParams.set('environment', environment)
  else if (url.pathname === '/automations/api/developer/proxy/clients') url.searchParams.set('env', environment)
  else if (url.pathname.endsWith('/credentials')) url.searchParams.set('environment', environment)
  return { ...request, url: url.toString(), headers: { ...request.headers, 'X-API-Key': apiKey } }
}
