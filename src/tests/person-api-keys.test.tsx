import { afterEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AccessAdministrationPage } from '../modules/auth/AccessAdministrationPage'
import { ActivityPage } from '../modules/activity/ActivityPage'
import { apiRequest } from '../api/finopsApi'

vi.mock('../api/finopsApi', () => ({ apiRequest: vi.fn() }))
vi.mock('../modules/auth/useAuth', () => ({ useAuth: () => ({
  access: { user: { id: 'admin', role: 'Admin' } }, refreshAccess: async () => {},
}) }))
afterEach(() => vi.resetAllMocks())

it('opens a read-only key list from a manageable person and closes it', async () => {
  const owner = { id: 'owner', email: 'owner@example.test', display_name: 'Owner', role: 'Operator', status: 'active', issuer: 'google', sub: 'owner-sub' }
  vi.mocked(apiRequest).mockImplementation(async (path) => path.endsWith('/keys')
    ? [{ id: 'key', name: 'Daily reports', status: 'active', scopes: [{ client_name: 'ACS', environment: 'prod' }] }]
    : [owner, { ...owner, id: 'founder', email: 'founder@example.test', display_name: 'Founder', is_super_admin_founder: true }])
  render(<MemoryRouter><AccessAdministrationPage /></MemoryRouter>)
  const trigger = await screen.findByRole('button', { name: 'View API keys for Owner' })
  expect(screen.queryByRole('button', { name: 'View API keys for Founder' })).not.toBeInTheDocument()
  trigger.focus()
  fireEvent.click(trigger)
  expect(await screen.findByRole('dialog', { name: 'API keys' })).toBeInTheDocument()
  fireEvent.click(await screen.findByRole('button', { name: /Active/ }))
  expect(await screen.findByText('Daily reports')).toBeInTheDocument()
  expect(screen.getByText('ACS')).toBeInTheDocument()
  expect(apiRequest).toHaveBeenCalledWith('/access/users/owner/keys')
  expect(screen.queryByRole('button', { name: /rotate|revoke|create key/i })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Close API keys' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(trigger).toHaveFocus()
})

it('requires a prior sign-in even for paused people and collapses status groups', async () => {
  vi.mocked(apiRequest).mockImplementation(async (path) => path.endsWith('/keys') ? [
    { id: 'revoked', name: 'Old key', status: 'revoked', scopes: [] },
    { id: 'active', name: 'Reports', status: 'active', scopes: ['Entity 1', 'Entity 2', 'Entity 3', 'Entity 4'].map((client_name) => ({ client_name, environment: 'prod' })) },
  ] : [
    { id: 'waiting', email: 'waiting@example.test', role: 'Viewer', status: 'active', sub: null },
    { id: 'paused-new', email: 'paused-new@example.test', role: 'Viewer', status: 'disabled', sub: null },
    { id: 'paused', email: 'paused@example.test', role: 'Viewer', status: 'disabled', sub: 'paused-sub' },
  ])
  render(<MemoryRouter><AccessAdministrationPage /></MemoryRouter>)
  const trigger = await screen.findByRole('button', { name: 'View API keys for paused@example.test' })
  expect(screen.queryByRole('button', { name: 'View API keys for waiting@example.test' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'View API keys for paused-new@example.test' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Invite person' })).toBeInTheDocument()
  fireEvent.click(trigger)
  await screen.findByRole('button', { name: /Active/ })
  const groups = within(screen.getByRole('dialog')).getAllByRole('region')
  expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual(['Active API keys', 'Revoked API keys'])
  expect(within(groups[0]).getByRole('button', { name: /Active/ })).toHaveAttribute('aria-expanded', 'false')
  expect(within(groups[0]).queryByText('Reports')).not.toBeInTheDocument()
  fireEvent.click(within(groups[0]).getByRole('button', { name: /Active/ }))
  expect(within(groups[0]).getByText('Reports')).toBeInTheDocument()
  expect(within(groups[1]).queryByText('Old key')).not.toBeInTheDocument()
  fireEvent.click(within(groups[1]).getByRole('button', { name: /Revoked/ }))
  expect(within(groups[1]).getByText('Old key')).toBeInTheDocument()
  fireEvent.click(within(groups[1]).getByRole('button', { name: /Revoked/ }))
  expect(within(groups[1]).queryByText('Old key')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '+1 more' }))
  expect(screen.getByRole('button', { name: '+1 more' })).toHaveClass('text-hq-teal')
  expect(screen.getByRole('button', { name: '+1 more' })).toHaveClass('bg-transparent')
  expect(document.querySelector('[popover][aria-label="Entities for Reports"]')).toHaveTextContent('Entity 4 · Production')
  expect(document.querySelector('[popover][aria-label="Entities for Reports"]')).toHaveTextContent('Entities for Reports')
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})

it('shows an empty key list without offering key creation', async () => {
  vi.mocked(apiRequest).mockImplementation(async (path) => path.endsWith('/keys') ? [] : [{
    id: 'owner', email: 'owner@example.test', role: 'Viewer', status: 'disabled', sub: 'owner-sub',
  }])
  render(<MemoryRouter><AccessAdministrationPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'View API keys for owner@example.test' }))
  expect(await screen.findByText('This person has no API keys.')).toBeInTheDocument()
})

it('opens the entity list by click, switches keys, and closes on outside click', async () => {
  vi.mocked(apiRequest).mockImplementation(async (path) => path.endsWith('/keys') ? ['First', 'Second'].map((name) => ({
    id: name, name, status: 'active', scopes: ['A', 'B', 'C', 'D'].map((client_name) => ({ client_name: `${name} ${client_name}`, environment: 'prod' })),
  })) : [{ id: 'owner', email: 'owner@example.test', role: 'Viewer', status: 'active', sub: 'owner-sub' }])
  render(<MemoryRouter><AccessAdministrationPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'View API keys for owner@example.test' }))
  fireEvent.click(await screen.findByRole('button', { name: /Active/ }))
  const more = await screen.findAllByRole('button', { name: '+1 more' })
  fireEvent.mouseEnter(more[0])
  expect(document.querySelector('[popover]')).not.toBeInTheDocument()
  fireEvent.click(more[0])
  const panel = document.querySelector('[popover][aria-label="Entities for First"]')!
  fireEvent.scroll(within(panel as HTMLElement).getByRole('list', { hidden: true }))
  expect(panel).toHaveTextContent('First D · Production')
  expect(more[0]).toHaveClass('text-hq-teal')
  fireEvent.click(more[1])
  expect(document.querySelector('[popover][aria-label="Entities for First"]')).not.toBeInTheDocument()
  expect(document.querySelector('[popover][aria-label="Entities for Second"]')).toBeInTheDocument()
  expect(more[0]).toHaveClass('text-slate-600')
  fireEvent.pointerDown(document.body)
  expect(document.querySelector('[popover][aria-label="Entities for Second"]')).not.toBeInTheDocument()
})

it('keeps QBO transactions and existing filters while displaying failed report details', async () => {
  vi.mocked(apiRequest).mockImplementation(async (path) => path.includes('/actors') ? [] : { items: [{
    id: 'event', occurred_at: '2026-12-01T12:00:00Z', actor: 'owner@example.test', key_name: 'Reports',
    action: 'Tried to view a report', status: 'failed', category: 'read', reference_id: 'request-123',
    http_status: 400, duration_ms: 22000, method: 'GET', path: '/qbo/entity/reports/customer-balance-detailed',
  }], total_count: 1, next_cursor: null })
  render(<MemoryRouter initialEntries={['/access/activity?scope=qbo_transactions']}><ActivityPage /></MemoryRouter>)
  await waitFor(() => expect(screen.getByText('Failed', { selector: 'span' })).toBeInTheDocument())
  expect(screen.getByRole('button', { name: 'QBO transactions' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByText('Details'))
  expect(screen.getByText('400')).toBeInTheDocument()
  expect(screen.getByText('22 s')).toBeInTheDocument()
  expect(screen.getByText('GET /qbo/entity/reports/customer-balance-detailed')).toBeInTheDocument()
})
