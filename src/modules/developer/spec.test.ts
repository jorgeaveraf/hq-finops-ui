import { describe, expect, it } from 'vitest'
import { applyDeveloperSelection, selectedCompanySpec } from './spec'

const company = '12345678-1234-1234-1234-123456789012'

describe('Gateway explorer operation presentation', () => {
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
    expect(Object.keys(selectedCompanySpec({ paths: { '/qbo/{client_id}/invoices': { get: {} } } }, '').paths)).toEqual([])
    expect(selectedCompanySpec({ paths: { '/auth/connect': { get: {} } } }, '').paths).toEqual({})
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
})
