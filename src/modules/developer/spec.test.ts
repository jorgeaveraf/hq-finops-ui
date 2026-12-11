import { describe, expect, it } from 'vitest'
import { applyDeveloperSelection, selectedCompanySpec } from './spec'

const company = '12345678-1234-1234-1234-123456789012'

describe('Gateway explorer read boundary', () => {
  it('shows only a selected company route and removes its path input', () => {
    const spec = selectedCompanySpec({ paths: {
      '/qbo/{client_id}/invoices': { get: { parameters: [
        { name: 'client_id', in: 'path' }, { name: 'environment', in: 'query' },
      ] }, post: { summary: 'write' } },
      '/clients': { get: {} },
    } }, company)
    expect(Object.keys(spec.paths)).toEqual([`/qbo/${company}/invoices`, '/clients'])
    expect(Object.keys(spec.paths[`/qbo/${company}/invoices`])).toEqual(['get'])
    expect(spec.paths[`/qbo/${company}/invoices`].get.parameters).toEqual([{ name: 'environment', in: 'query' }])
    expect(Object.keys(selectedCompanySpec({ paths: { '/qbo/{client_id}/invoices': { get: {} } } }, '').paths)).toEqual([])
  })

  it('sends the exact entered key only as a header and applies the environment', () => {
    const request = applyDeveloperSelection({ method: 'GET', url: `/automations/api/developer/proxy/qbo/${company}/invoices` }, 'qgk_example', 'sandbox')
    expect(request.headers['X-API-Key']).toBe('qgk_example')
    expect(request.url).toContain('environment=sandbox')
    expect(request.url).not.toContain('qgk_example')
    expect(() => applyDeveloperSelection({ method: 'POST', url: request.url }, 'qgk_example', 'sandbox')).toThrow()
    expect(() => applyDeveloperSelection({ method: 'GET', url: 'https://other.example/qbo' }, 'qgk_example', 'sandbox')).toThrow()
    expect(() => applyDeveloperSelection({ method: 'GET', url: request.url }, 'qgk_ secret', 'sandbox')).toThrow()
  })
})
