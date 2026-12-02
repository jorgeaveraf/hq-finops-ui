import { afterEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ActivityPage } from '../modules/activity/ActivityPage'
import { MemoryRouter } from 'react-router-dom'

afterEach(() => vi.restoreAllMocks())

it('shows the total and lets a person jump to a page without stepping through each one', async () => {
  const requestedPages: number[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(String(input), 'http://localhost')
    if (url.pathname.endsWith('/access/activity/actors')) return new Response('[]', { status: 200 })
    const page = Number(url.searchParams.get('page'))
    requestedPages.push(page)
    return new Response(JSON.stringify({
      items: [{ id: `event-${page}`, occurred_at: '2026-11-18T12:00:00Z', reference_id: null,
        actor: 'ana@example.test', key_name: null, client_name: null, target_name: null,
        environment: null, action: `Updated page ${page}`, category: 'update', status: 'completed' }],
      next_cursor: page < 5 ? 'next' : null, total_count: 113,
    }), { status: 200 })
  })

  render(<MemoryRouter><ActivityPage /></MemoryRouter>)
  expect(await screen.findByText('updated page 1')).toBeInTheDocument()
  const pagination = screen.getByRole('navigation', { name: 'Activity pages' })
  expect(pagination).toHaveTextContent('of 5')
  fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
  expect(await screen.findByText('updated page 2')).toBeInTheDocument()
  const input = screen.getByRole('textbox', { name: 'Go to page' })
  fireEvent.change(input, { target: { value: '5' } })
  fireEvent.blur(input)
  expect(await screen.findByText('updated page 5')).toBeInTheDocument()
  expect(requestedPages).toEqual([1, 2, 5])
  expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled()
  fireEvent.change(input, { target: { value: '9' } })
  fireEvent.blur(input)
  await waitFor(() => expect(input).toHaveValue('5'))
  expect(requestedPages).toEqual([1, 2, 5])
})

it('refreshes QBO activity from the first page without losing the selected operation', async () => {
  const requests: string[] = []
  let actorRequests = 0
  let latest = false
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(String(input), 'http://localhost')
    if (url.pathname.endsWith('/access/activity/actors')) {
      actorRequests += 1
      return Response.json([])
    }
    requests.push(url.search)
    const page = Number(url.searchParams.get('page'))
    return Response.json({ items: [{ id: `event-${page}`, occurred_at: '2026-12-02T12:00:00Z', reference_id: null,
      actor: 'ana@example.test', key_name: null, client_name: null, target_name: null,
      environment: null, action: `Updated ${latest ? 'new' : 'old'} page ${page}`, category: 'update', status: 'completed' }],
    next_cursor: page === 1 ? 'next' : null, total_count: 50 })
  })

  render(<MemoryRouter initialEntries={['/access/activity?scope=qbo_transactions']}><ActivityPage /></MemoryRouter>)
  expect(await screen.findByText('updated old page 1')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /^Operation / }))
  fireEvent.click(screen.getByRole('option', { name: 'Updated' }))
  await waitFor(() => expect(requests.at(-1)).toContain('category=update'))
  fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
  expect(await screen.findByText('updated old page 2')).toBeInTheDocument()

  latest = true
  fireEvent.click(screen.getByRole('button', { name: 'Refresh activity' }))
  expect(await screen.findByText('updated new page 1')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'QBO transactions' })).toHaveAttribute('aria-pressed', 'true')
  expect(requests.at(-1)).toContain('scope=qbo_transactions&page=1&category=update')
  expect(screen.getByRole('textbox', { name: 'Go to page' })).toHaveValue('1')
  await waitFor(() => expect(actorRequests).toBeGreaterThan(1))
})

it('keeps the previous activity visible if a refresh fails and allows retry', async () => {
  let fail = false
  let latest = false
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    if (String(input).includes('/access/activity/actors?')) return Response.json([])
    if (fail) return Response.json({ message: 'Temporary failure' }, { status: 503 })
    return Response.json({ items: [{ id: 'event', occurred_at: '2026-12-02T12:00:00Z', reference_id: null,
      actor: 'ana@example.test', key_name: null, client_name: null, target_name: null,
      environment: null, action: `Updated ${latest ? 'new' : 'old'} activity`, category: 'update', status: 'completed' }],
    next_cursor: null, total_count: 1 })
  })

  render(<MemoryRouter><ActivityPage /></MemoryRouter>)
  expect(await screen.findByText('updated old activity')).toBeInTheDocument()
  fail = true
  fireEvent.click(screen.getByRole('button', { name: 'Refresh activity' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Temporary failure')
  expect(screen.getByText('updated old activity')).toBeInTheDocument()
  fail = false
  latest = true
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('updated new activity')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
