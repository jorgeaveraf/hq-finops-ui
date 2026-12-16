import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { McpConsentPage } from './McpConsentPage'

vi.mock('./useAuth', () => ({ useAuth: () => ({ user: null }) }))
vi.mock('../../api/finopsApi', () => ({ apiRequest: vi.fn() }))

describe('McpConsentPage', () => {
  it('shows only the invalid-request state when the request is malformed', () => {
    render(<MemoryRouter initialEntries={['/mcp/consent']}><McpConsentPage /></MemoryRouter>)

    expect(screen.getByRole('alert')).toHaveTextContent('This authorization request is invalid.')
    expect(screen.queryByText('Checking authorization request…')).not.toBeInTheDocument()
  })
})
