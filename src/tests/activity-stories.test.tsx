import { afterEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ActivityPage } from '../modules/activity/ActivityPage'
import { ActivityDateFilter } from '../modules/activity/ActivityDateFilter'
import { MemoryRouter, NavLink, Route, Routes } from 'react-router-dom'

const originalShowModal = HTMLDialogElement.prototype.showModal
const originalClose = HTMLDialogElement.prototype.close
afterEach(() => {
  vi.restoreAllMocks()
  HTMLDialogElement.prototype.showModal = originalShowModal
  HTMLDialogElement.prototype.close = originalClose
})

it('searches activity by words and resets the search when changing scope', async () => {
  const requests: string[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    requests.push(url)
    return Response.json({ items: [], next_cursor: null, total_count: 0 })
  })
  render(<MemoryRouter><ActivityPage /></MemoryRouter>)
  await screen.findByText('No activity found')
  expect(screen.getByRole('button', { name: 'All activity' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search activity' }), { target: { value: 'invoice jorge' } })
  await waitFor(() => expect(requests.some((url) => url.includes('search=invoice+jorge'))).toBe(true))
  fireEvent.click(screen.getByRole('button', { name: 'QBO transactions' }))
  await waitFor(() => expect(requests.some((url) => url.includes('scope=qbo_transactions&page=1') && !url.includes('search='))).toBe(true))
  expect(screen.getByRole('searchbox', { name: 'Search activity' })).toHaveValue('')
})

it('returns to All activity when Activity navigation is clicked from QBO transactions', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    if (String(input).includes('/access/activity/actors?')) return Response.json([])
    return Response.json({ items: [], next_cursor: null, total_count: 0 })
  })
  render(<MemoryRouter initialEntries={['/access/activity']}>
    <NavLink to="/access/activity">Activity</NavLink>
    <Routes><Route path="/access/activity" element={<ActivityPage />} /></Routes>
  </MemoryRouter>)
  await screen.findByText('No activity found')
  fireEvent.click(screen.getByRole('button', { name: 'QBO transactions' }))
  expect(screen.getByRole('button', { name: 'QBO transactions' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('link', { name: 'Activity' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'All activity' })).toHaveAttribute('aria-pressed', 'true'))
})

it('does not navigate to months before the visible 15-day range', () => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-26T12:00:00'))
  try {
    render(<ActivityDateFilter from="" to="" onChange={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'When Any time' }))
    fireEvent.click(screen.getByRole('option', { name: 'Choose dates…' }))
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Nov 11, 2026' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Nov 12, 2026' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  } finally {
    vi.useRealTimers()
  }
})

it('presents completed events without a redundant status label', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    if (String(input).includes('/access/activity/actors?')) return new Response('[]', { status: 200 })
    return new Response(JSON.stringify({ items: [
      { id: 'grant', occurred_at: '2026-11-18T15:37:40Z', reference_id: 'ref-1', actor: 'jorge.vera@headquarters.co', key_name: null, client_name: null, target_name: 'fna@headquarters.co', environment: null, action: 'Granted fna@headquarters.co permission to edit entities', category: 'create', status: 'completed' },
      { id: 'revoke', occurred_at: '2026-11-18T15:18:28Z', reference_id: 'ref-2', actor: 'jorge.vera@headquarters.co', actor_name: 'Jorge Vera', key_name: null, client_name: null, target_name: 'Jorge Vera', target_email: 'jorge.vera@headquarters.co', environment: null, action: "Revoked Jorge Vera's permission to delete entities", category: 'delete', status: 'completed' },
      { id: 'role', occurred_at: '2026-11-18T15:26:11Z', reference_id: null, actor: 'jorge.vera@headquarters.co', actor_name: 'Jorge Vera', key_name: null, client_name: null, target_name: 'Fiona Alvarez', target_email: 'fna@headquarters.co', environment: null, action: 'Updated Fiona Alvarez: role set to Operator', category: 'update', status: 'completed' },
    ], next_cursor: null, total_count: 3 }), { status: 200 })
  })

  render(<MemoryRouter><ActivityPage /></MemoryRouter>)
  const history = await screen.findByLabelText('Activity history')
  const events = within(history).getAllByRole('article')
  expect(events).toHaveLength(3)
  expect(history).toHaveTextContent('November 18, 2026')
  expect(screen.queryByText(/Showing the last 15 days/)).not.toBeInTheDocument()
  fireEvent.focus(screen.getByRole('button', { name: 'About Activity history' }))
  expect(screen.getByRole('tooltip')).toHaveTextContent('Showing the last 15 days.')
  expect(screen.getByRole('tooltip')).not.toHaveTextContent('30 days')
  expect(events[0]).toHaveTextContent('jorge.vera@headquarters.co granted fna@headquarters.co permission to edit entities')
  expect(events[1]).toHaveTextContent('Jorge Vera revoked their own permission to delete entities')
  expect(events[1].querySelector('time')?.parentElement).not.toHaveTextContent('Completed')
  expect(events[1].querySelector('.text-rose-800')).toBeNull()
  expect(events[2]).toHaveTextContent("Jorge Vera changed Fiona Alvarez's role to Operator")
  expect(history).not.toHaveTextContent('Not permitted')
})

it('moves Action into advanced search and offers Viewed separately from Other', async () => {
  const requests: string[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    if (url.includes('/access/activity/actors?')) return new Response('[]', { status: 200 })
    requests.push(url)
    return new Response(JSON.stringify({ items: [], next_cursor: null, total_count: 0 }), { status: 200 })
  })
  render(<MemoryRouter><ActivityPage /></MemoryRouter>)
  await screen.findByText('No activity found')
  expect(screen.queryByRole('button', { name: /^Operation / })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Advanced search/ }))
  fireEvent.click(screen.getByRole('button', { name: /^Action / }))
  expect(screen.getByRole('option', { name: 'Viewed' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('option', { name: 'Updated' }))
  fireEvent.click(screen.getByRole('button', { name: /^Action / }))
  fireEvent.click(screen.getByRole('option', { name: 'Any action' }))
  await waitFor(() => expect(requests.at(-1)).not.toContain('category='))
  expect(requests.at(-1)).toContain('scope=completed&page=1')
})

it('combines advanced filters with keyword, retains them when collapsed, and clears them', async () => {
  const requests: string[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    requests.push(String(input))
    return Response.json({ items: [], next_cursor: null, total_count: 0 })
  })
  render(<MemoryRouter><ActivityPage /></MemoryRouter>)
  await screen.findByText('No activity found')
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search activity' }), { target: { value: 'invoice' } })
  fireEvent.click(screen.getByRole('button', { name: /Advanced search/ }))
  fireEvent.click(screen.getByRole('button', { name: /^Action / }))
  fireEvent.click(screen.getByRole('option', { name: 'Viewed' }))
  fireEvent.click(screen.getByRole('button', { name: /^Source / }))
  fireEvent.click(screen.getByRole('option', { name: 'MCP' }))
  fireEvent.click(screen.getByRole('button', { name: /^Result / }))
  fireEvent.click(screen.getByRole('option', { name: 'Failed' }))
  fireEvent.change(screen.getByRole('searchbox', { name: 'Actor' }), { target: { value: 'Jorge' } })
  await waitFor(() => expect(requests.some((url) => url.includes('search=invoice') && url.includes('category=read') && url.includes('source=mcp') && url.includes('status=failed') && url.includes('actor_query=Jorge'))).toBe(true))
  fireEvent.click(screen.getByRole('button', { name: /Advanced search/ }))
  expect(screen.getByLabelText('Active advanced filters')).toHaveTextContent('Actor: Jorge')
  expect(screen.getByLabelText('Active advanced filters')).toHaveTextContent('Action: Viewed')
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
  await waitFor(() => expect(requests.at(-1)).not.toContain('actor_query='))
  expect(requests.at(-1)).not.toContain('category=')
  expect(screen.getByRole('searchbox', { name: 'Search activity' })).toHaveValue('')
})

it('keeps the Activity error steady while a changed filter is pending', async () => {
  let resolveRetry: ((response: Response) => void) | undefined
  let requests = 0
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    requests += 1
    if (requests === 1) return Response.json({ message: 'Invalid Activity filters' }, { status: 400 })
    return new Promise<Response>((resolve) => { resolveRetry = resolve })
  })
  render(<MemoryRouter><ActivityPage /></MemoryRouter>)
  await screen.findByRole('alert')
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search activity' }), { target: { value: 'invoice' } })
  await waitFor(() => expect(requests).toBe(2))
  expect(screen.getByRole('alert')).toHaveTextContent('Invalid Activity filters')
  expect(screen.getByText('Activity unavailable')).toBeInTheDocument()
  expect(screen.queryByText('Updating…')).not.toBeInTheDocument()
  expect(screen.queryByText('Loading activity…')).not.toBeInTheDocument()
  resolveRetry?.(Response.json({ items: [], next_cursor: null, total_count: 0 }))
  await screen.findByText('No activity found')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('can clear a date filter with Any time', async () => {
  const requests: string[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    if (url.includes('/access/activity/actors?')) return new Response('[]', { status: 200 })
    requests.push(url)
    return new Response(JSON.stringify({ items: [], next_cursor: null, total_count: 0 }), { status: 200 })
  })
  render(<MemoryRouter><ActivityPage /></MemoryRouter>)
  await screen.findByText('No activity found')
  fireEvent.click(screen.getByRole('button', { name: /^When / }))
  fireEvent.click(screen.getByRole('option', { name: 'Last 7 days' }))
  await waitFor(() => expect(requests.at(-1)).toContain('from_at='))
  fireEvent.click(screen.getByRole('button', { name: /^When / }))
  fireEvent.click(screen.getByRole('option', { name: 'Any time' }))
  await waitFor(() => expect(requests.at(-1)).not.toContain('from_at='))
  expect(screen.getByRole('button', { name: 'When Any time' })).toBeInTheDocument()
})

it('shows the QuickBooks record and a concise audit detail', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    if (String(input).includes('/access/activity/actors?')) return new Response('[]', { status: 200 })
    return new Response(JSON.stringify({ items: [{
      id: 'vendor', occurred_at: '2026-11-24T15:57:00Z', reference_id: 'req-vendor',
      actor: 'fna@example.test', actor_name: 'Fiona Alvarez', key_name: 'test 2',
      client_name: 'ACME edited2', target_name: 'ACME edited2', environment: 'sandbox',
      action: 'Created QuickBooks vendor “Nova Farms Logistics” for ACME edited2',
      record_type: 'vendor', record_name: 'Nova Farms Logistics', record_id: '123',
      category: 'create', status: 'completed',
    }], next_cursor: null, total_count: 1 }), { status: 200 })
  })
  render(<MemoryRouter><ActivityPage /></MemoryRouter>)
  const event = await screen.findByRole('article')
  expect(event).toHaveTextContent('Fiona Alvarez created QuickBooks vendor “Nova Farms Logistics” for ACME edited2')
  fireEvent.click(within(event).getByText('Details'))
  expect(event).toHaveTextContent('QuickBooks ID123')
  expect(event).toHaveTextContent('API keytest 2')
  expect(event).toHaveTextContent('Support referencereq-vendor')
  expect(within(event).getByRole('button', { name: 'Copy support reference' })).toBeInTheDocument()
})

it('keeps the row concise and shows consistent details for an MCP event without a support reference', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    if (String(input).includes('/access/activity/actors?')) return Response.json([])
    return Response.json({ items: [{
      id: 'targets', occurred_at: '2026-12-14T16:49:00Z', reference_id: null,
      actor: 'jorge@example.test', actor_name: 'Jorge Vera', key_name: null,
      channel: 'mcp', operation: 'qbo.targets.list', client_name: null,
      target_name: null, environment: 'sandbox',
      method: 'GET', path: '/qbo/accessible-clients', http_status: 200,
      action: 'Viewed accessible QuickBooks entities', category: 'read', status: 'completed',
    }], next_cursor: null, total_count: 1 })
  })
  render(<MemoryRouter><ActivityPage /></MemoryRouter>)
  const event = await screen.findByRole('article')
  expect(event).toHaveTextContent('Jorge Vera viewed accessible QuickBooks entities')
  expect(event).toHaveTextContent('MCP')
  expect(event.querySelector('time')?.parentElement).not.toHaveTextContent('Sandbox')
  expect(event.querySelector('time')?.parentElement).not.toHaveTextContent('Completed')
  fireEvent.click(within(event).getByText('Details'))
  expect(event).toHaveTextContent('ResultCompleted')
  expect(event).toHaveTextContent('Operationqbo.targets.list')
  expect(event).toHaveTextContent('RequestGET /qbo/accessible-clients')
  expect(event).toHaveTextContent('EnvironmentSandbox')
})

it('identifies a denied FinOps explorer read in Activity', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    if (String(input).includes('/access/activity/actors?')) return Response.json([])
    return Response.json({ items: [{
      id: 'finops-read', occurred_at: '2026-12-11T15:31:02Z', reference_id: 'req-finops',
      actor: 'Unidentified actor', key_name: 'Unidentified API key', client_name: null,
      target_name: null, environment: 'sandbox', channel: 'finops',
      method: 'GET', path: '/clients', http_status: 401,
      action: 'Tried to view entity list', category: 'read', status: 'denied',
    }], next_cursor: null, total_count: 1 })
  })
  render(<MemoryRouter><ActivityPage /></MemoryRouter>)
  const event = await screen.findByRole('article')
  expect(event).toHaveTextContent('FinOps explorer')
  fireEvent.click(within(event).getByText('Details'))
  expect(event).toHaveTextContent('GET /clients')
  expect(event).toHaveTextContent('ChannelFinOps explorer')
  expect(event).toHaveTextContent('HTTP status401')
})

it('shows concrete permission changes in an access event', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    if (String(input).includes('/access/activity/actors?')) return Response.json([])
    return Response.json({ items: [{
      id: 'policy', occurred_at: '2026-11-26T15:57:00Z', reference_id: 'req-policy',
      actor: 'founder@example.test', key_name: null, client_name: null,
      target_name: 'Fiona', target_email: 'fna@example.test', environment: null,
      action: 'Updated Fiona: 2 entity permissions granted',
      access_changes: ['Granted Read QuickBooks data on ACME', 'Granted Edit QuickBooks data on ACME'],
      category: 'update', status: 'completed',
    }], next_cursor: null, total_count: 1 })
  })
  render(<MemoryRouter><ActivityPage /></MemoryRouter>)
  const event = await screen.findByRole('article')
  fireEvent.click(within(event).getByText('Details'))
  expect(event).toHaveTextContent('Granted Read QuickBooks data on ACME')
  expect(event).toHaveTextContent('Granted Edit QuickBooks data on ACME')
})
