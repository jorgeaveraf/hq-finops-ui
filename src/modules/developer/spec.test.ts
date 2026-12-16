import { describe, expect, it } from 'vitest'
import { applyDeveloperOAuthSelection, applyDeveloperSelection, EXPLORER_COMPANY_ID, operationUsesSelectedCompany, selectedCompanyRequestUrl, selectedCompanySpec } from './spec'

const company = '12345678-1234-1234-1234-123456789012'

describe('Gateway explorer operation presentation', () => {
  it('distinguishes global operations from those using the selected company', () => {
    expect(operationUsesSelectedCompany('/clients/groups')).toBe(false)
    expect(operationUsesSelectedCompany('/clients')).toBe(false)
    expect(operationUsesSelectedCompany('/qbo/accessible-clients')).toBe(false)
    expect(operationUsesSelectedCompany('/qbo/{client_id}/payments')).toBe(true)
    expect(operationUsesSelectedCompany(`/qbo/${EXPLORER_COMPANY_ID}/payments`)).toBe(true)
    expect(operationUsesSelectedCompany('/auth/connect')).toBe(true)
  })
  it('uses the selected company only when a request is sent', () => {
    const url = `/automations/api/developer/oauth-proxy/qbo/${EXPLORER_COMPANY_ID}/accounts/{account_id}`
    expect(selectedCompanyRequestUrl(url, company)).toContain(`/qbo/${company}/accounts/`)
    expect(() => selectedCompanyRequestUrl(url, '')).toThrow('Choose a company')
    expect(selectedCompanyRequestUrl('/automations/api/developer/oauth-proxy/clients', company))
      .toBe('/automations/api/developer/oauth-proxy/clients')
  })
  it('shows only a selected company route and removes its path input', () => {
    const spec = selectedCompanySpec({ paths: {
      '/qbo/{client_id}/invoices': { get: { tags: ['qbo'], parameters: [
        { name: 'client_id', in: 'path' }, { name: 'environment', in: 'query' },
        { name: 'start_date', in: 'query' },
      ] }, post: { summary: 'write', tags: ['qbo'] } },
      '/clients': { get: { tags: ['clients'], parameters: [{ name: 'env', in: 'query' }] } },
      '/auth/connect': { get: { tags: ['auth'], parameters: [
        { name: 'client_id', in: 'query' }, { name: 'env', in: 'query' },
      ] } },
    } }, company)
    expect(Object.keys(spec.paths)).toEqual([`/qbo/${company}/invoices`, '/clients', '/auth/connect'])
    expect(Object.keys(spec.paths[`/qbo/${company}/invoices`])).toEqual(['get', 'post'])
    expect(spec.paths[`/qbo/${company}/invoices`].get.parameters).toEqual([{ name: 'start_date', in: 'query' }])
    expect(spec.paths[`/qbo/${company}/invoices`].get.tags).toEqual(['qbo'])
    expect(spec.paths[`/qbo/${company}/invoices`].post.tags).toEqual(['qbo'])
    expect(spec.paths['/clients'].get.tags).toEqual(['clients'])
    expect(spec.paths['/clients'].get.parameters).toEqual([])
    expect(spec.paths['/auth/connect'].get.tags).toEqual(['auth'])
    expect(spec.paths['/auth/connect'].get.parameters).toEqual([])
    const unselected = selectedCompanySpec({ paths: {
      '/qbo/{client_id}/invoices': { get: { parameters: [{ name: 'client_id', in: 'path' }] } },
      '/auth/connect': { get: { parameters: [{ name: 'client_id', in: 'query' }] } },
    } }, '')
    expect(Object.keys(unselected.paths)).toEqual(['/qbo/{client_id}/invoices', '/auth/connect'])
    expect(unselected.paths['/qbo/{client_id}/invoices'].get.parameters).toEqual([{ name: 'client_id', in: 'path' }])
    expect(unselected.paths['/auth/connect'].get.parameters).toEqual([{ name: 'client_id', in: 'query' }])
  })

  it('preserves Gateway tags and leaves newly published untagged routes to Swagger', () => {
    const spec = selectedCompanySpec({ paths: {
      '/qbo/{client_id}/reports/balance-sheet': { get: { summary: 'Balance Sheet', tags: ['reports'] } },
      '/qbo/{client_id}/new-resource': { get: { summary: 'New read' } },
    } }, company)
    expect(spec.paths[`/qbo/${company}/reports/balance-sheet`].get.tags).toEqual(['reports'])
    expect(spec.paths[`/qbo/${company}/new-resource`].get.tags).toBeUndefined()
  })

  it('sends the exact entered key only as a header and applies the environment', () => {
    const request = applyDeveloperSelection({ method: 'GET', url: `/automations/api/developer/proxy/qbo/${company}/invoices` }, 'qgk_example', 'sandbox', company)
    expect(request.headers['X-API-Key']).toBe('qgk_example')
    expect(request.url).toContain('environment=sandbox')
    expect(request.url).not.toContain('qgk_example')
    expect(() => applyDeveloperSelection({ method: 'POST', url: request.url }, 'qgk_example', 'sandbox', company)).toThrow()
    expect(() => applyDeveloperSelection({ method: 'GET', url: 'https://other.example/qbo' }, 'qgk_example', 'sandbox', company)).toThrow()
    expect(() => applyDeveloperSelection({ method: 'GET', url: request.url }, 'qgk_ secret', 'sandbox', company)).toThrow()
    const targets = applyDeveloperSelection({ method: 'GET', url: '/automations/api/developer/proxy/qbo/accessible-clients' }, 'qgk_example', 'sandbox', company)
    expect(targets.url).not.toContain('environment=')
    const connect = applyDeveloperSelection({ method: 'GET', url: '/automations/api/developer/proxy/auth/connect' }, 'qgk_example', 'sandbox', company)
    expect(connect.url).toContain(`client_id=${company}&env=sandbox`)
    expect(connect.url).not.toContain('qgk_example')
  })

  it('uses the FinOps session for OAuth writes and connection links', () => {
    const write = applyDeveloperOAuthSelection({ method: 'POST',
      url: `/automations/api/developer/oauth-proxy/qbo/${company}/invoices`,
      headers: { 'X-API-Key': 'stale-key', Authorization: 'Bearer stale' } }, 'sandbox', company, 'csrf-session')
    expect(write.url).toContain('environment=sandbox')
    expect(write.headers['X-CSRF-Token']).toBe('csrf-session')
    expect(write.headers['X-API-Key']).toBeUndefined()
    expect(write.headers.Authorization).toBeUndefined()
    const connect = applyDeveloperOAuthSelection({ method: 'GET',
      url: '/automations/api/developer/oauth-proxy/auth/connect' }, 'sandbox', company, 'csrf-session')
    expect(connect.url).toContain(`client_id=${company}&env=sandbox`)
    expect(connect.headers['X-CSRF-Token']).toBe('csrf-session')
    expect(() => applyDeveloperOAuthSelection({ method: 'PATCH', url: write.url }, 'sandbox', company, null)).toThrow()
    expect(() => applyDeveloperOAuthSelection({ method: 'POST', url: 'https://other.example/qbo' }, 'sandbox', company, 'csrf-session')).toThrow()
    const createClient = applyDeveloperOAuthSelection({ method: 'POST',
      url: '/automations/api/developer/oauth-proxy/clients' }, 'sandbox', '', 'csrf-session')
    expect(createClient.url).not.toContain('env=')
    expect(createClient.headers['X-CSRF-Token']).toBe('csrf-session')
    const listClients = applyDeveloperOAuthSelection({ method: 'GET',
      url: '/automations/api/developer/oauth-proxy/clients' }, 'sandbox', '', null)
    expect(listClients.url).toContain('env=sandbox')
    const rotate = applyDeveloperOAuthSelection({ method: 'POST',
      url: `/automations/api/developer/oauth-proxy/clients/${company}/credentials/rotate` },
    'sandbox', company, 'csrf-session')
    expect(rotate.url).toContain('environment=sandbox')
  })
})
