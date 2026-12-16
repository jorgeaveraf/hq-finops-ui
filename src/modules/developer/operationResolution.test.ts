import { describe, expect, it } from 'vitest'
import { operationResolutionSpec } from './operationResolution'

describe('operationResolutionSpec', () => {
  it('keeps only references reachable from the opened operation', () => {
    const spec = {
      openapi: '3.0.0', info: { title: 'Reference', version: '1' },
      paths: {
        '/accounts': { get: { responses: { 200: { $ref: '#/components/responses/Account' } } } },
        '/other': { get: { responses: { 200: { $ref: '#/components/responses/Other' } } } },
      },
      components: {
        responses: {
          Account: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Account' } } } },
          Other: { description: 'Unrelated' },
        },
        schemas: { Account: { type: 'object' }, Other: { type: 'object' } },
      },
    }
    const reduced = operationResolutionSpec(spec, ['paths', '/accounts', 'get'])
    expect(reduced?.paths).toEqual({ '/accounts': spec.paths['/accounts'] })
    expect(reduced?.components).toEqual({
      responses: { Account: spec.components.responses.Account },
      schemas: { Account: spec.components.schemas.Account },
    })
  })

  it('leaves external references to the existing resolver', () => {
    const spec = { paths: { '/other': { get: { responses: { 200: { $ref: 'https://example.com/schema' } } } } } }
    expect(operationResolutionSpec(spec, ['paths', '/other', 'get'])).toBeNull()
  })
})
