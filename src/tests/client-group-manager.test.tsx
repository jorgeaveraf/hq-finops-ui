import { createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { ClientListPage } from '../modules/qbo/pages/ClientListPage'

afterEach(() => vi.restoreAllMocks())

const accessibleGroups = [
  { name: 'sample_group', display_name: 'Sample Group', entity_count: 2 },
  { name: 'target_group', display_name: 'Target Group', entity_count: 1 },
]

it('hides move and delete when the client contains entities outside the accessible scope', async () => {
  const entity = { id: 'client-1', name: 'north', client_group: 'sample_group', client_group_display_name: 'Sample Group', status: 'active', metadata: { tier: 'sandbox' }, environments: ['sandbox'] }
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const path = String(input)
    if (path.endsWith('/clients/groups')) return Response.json([])
    return Response.json([entity])
  })
  render(<MemoryRouter><ClientListPage /></MemoryRouter>)
  expect(await screen.findByRole('button', { name: 'Sample Group, 1 entity' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Client actions for Sample Group' })).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Create entity' })).toBeInTheDocument()
})

it('offers move for a visible entity in a partially accessible client while hiding delete', async () => {
  const source = { id: 'client-1', name: 'north', client_group: 'sample_group', client_group_display_name: 'Sample Group', status: 'active', metadata: { tier: 'sandbox' }, environments: ['sandbox'] }
  const destination = { ...source, id: 'client-2', name: 'south', client_group: 'target_group', client_group_display_name: 'Target Group' }
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => String(input).endsWith('/clients/groups')
    ? Response.json([]) : Response.json([source, destination]))
  render(<MemoryRouter><ClientListPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Client actions for Sample Group' }))
  expect(screen.getByRole('menuitem', { name: 'Move entities' })).toBeInTheDocument()
  expect(screen.queryByRole('menuitem', { name: 'Delete client' })).not.toBeInTheDocument()
})

it('hides move without an accessible destination but keeps delete for a fully accessible client', async () => {
  const entity = { id: 'client-1', name: 'north', client_group: 'sample_group', status: 'active', metadata: { tier: 'sandbox' }, environments: ['sandbox'] }
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => String(input).endsWith('/clients/groups')
    ? Response.json([accessibleGroups[0]]) : Response.json([entity]))
  render(<MemoryRouter><ClientListPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Client actions for Sample Group' }))
  expect(screen.queryByRole('menuitem', { name: 'Move entities' })).not.toBeInTheDocument()
  expect(screen.getByRole('menuitem', { name: 'Delete client' })).toBeInTheDocument()
})

it('explains a destination entity name conflict after a move is authorized', async () => {
  const first = { id: 'client-1', name: 'north', client_group: 'sample_group', client_group_display_name: 'Sample Group', status: 'active', metadata: { tier: 'sandbox' }, environments: ['sandbox'] }
  const target = { ...first, id: 'client-2', client_group: 'target_group', client_group_display_name: 'Target Group' }
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = String(input)
    if (path.endsWith('/clients/groups')) return Response.json(accessibleGroups)
    if (path.includes('/groups/sample_group/impact')) return Response.json({ group: 'sample_group', display_name: 'Sample Group', entities: [{ id: first.id, name: first.name }] })
    if (path.includes('/groups/sample_group/move') && init?.method === 'POST') return Response.json({ message: 'Destination group already contains an entity with the same name and environment' }, { status: 409 })
    return Response.json([first, target])
  })
  render(<MemoryRouter><ClientListPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Client actions for Sample Group' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Move entities' }))
  const dialog = await screen.findByRole('dialog', { name: 'Move entities' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Select North' }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Destination client Choose a client' }))
  fireEvent.click(within(dialog).getByRole('option', { name: 'Target Group' }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Move 1 entity' }))
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('same name already exists in Target Group')
})

it('opens a focused delete dialog and offers a direct path to moving entities', async () => {
  const first = { id: '477751f2-1142-4283-a3c0-387f8aa45fbd', name: 'north', client_group: 'sample_group', client_group_display_name: 'Sample Group', status: 'active', metadata: { tier: 'sandbox' }, environments: ['sandbox'] }
  const second = { ...first, id: '00000000-0000-4000-8000-000000000002', name: 'south' }
  const target = { ...first, id: '00000000-0000-4000-8000-000000000003', name: 'west', client_group: 'target_group', client_group_display_name: 'Target Group' }
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const path = String(input)
    if (path.endsWith('/clients/groups')) return Response.json(accessibleGroups)
    if (path.includes('/groups/sample_group/impact')) return Response.json({ group: 'sample_group', display_name: 'Sample Group', entities: [{ id: first.id, name: 'north' }, { id: second.id, name: 'south' }] })
    return Response.json([first, second, target])
  })
  render(<MemoryRouter><ClientListPage /></MemoryRouter>)
  fireEvent.change(await screen.findByPlaceholderText('Entity or client'), { target: { value: 'north' } })
  fireEvent.click(screen.getByRole('button', { name: 'Client actions for Sample Group' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('menuitem', { name: 'Delete client' }))
  const dialog = await screen.findByRole('dialog', { name: 'Delete client' })
  expect(within(dialog).queryByRole('tab')).not.toBeInTheDocument()
  expect(within(dialog).getByText(/all 2 associated entities/)).toBeInTheDocument()
  expect(within(dialog).queryByRole('button', { name: 'Select all' })).not.toBeInTheDocument()
  const deleteButton = within(dialog).getByRole('button', { name: 'Delete client and all entities' })
  expect(deleteButton).toHaveClass('icon-first-action')
  expect(deleteButton).toBeDisabled()
  const confirmation = within(dialog).getByLabelText(/Type Sample Group to confirm/)
  for (const event of [createEvent.paste(confirmation), createEvent.drop(confirmation), createEvent.copy(confirmation), createEvent.cut(confirmation)]) {
    fireEvent(confirmation, event)
    expect(event.defaultPrevented).toBe(true)
  }
  expect(confirmation).toHaveValue('')
  fireEvent.change(confirmation, { target: { value: 'Sample Group' } })
  expect(deleteButton).toBeEnabled()
  expect(fetchMock).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ method: 'DELETE' }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Move some or all entities instead' }))
  expect(within(dialog).getByRole('heading', { name: 'Move entities' })).toBeInTheDocument()
  expect(within(dialog).getByRole('button', { name: 'Back to delete client' })).toBeInTheDocument()
  expect(within(dialog).getByRole('button', { name: 'Select all' })).toBeInTheDocument()
  expect(within(dialog).queryByRole('button', { name: 'Delete client and all entities' })).not.toBeInTheDocument()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Select North' }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
  expect(within(dialog).getByRole('heading', { name: 'Abandon this process?' })).toBeInTheDocument()
  expect(within(dialog).getByText(/No entities will be moved/)).toBeInTheDocument()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Keep working' }))
  expect(within(dialog).getByRole('button', { name: 'Select North' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Back to delete client' }))
  expect(within(dialog).getByRole('heading', { name: 'Delete client' })).toBeInTheDocument()
  expect(within(dialog).getByLabelText(/Type Sample Group to confirm/)).toHaveValue('')
  expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false)
  fireEvent.click(dialog)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Client actions for Sample Group' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Move entities' }))
  const reopened = await screen.findByRole('dialog', { name: 'Move entities' })
  fireEvent.click(within(reopened).getByRole('button', { name: 'Select South' }))
  fireEvent.click(reopened)
  expect(within(reopened).getByRole('heading', { name: 'Abandon this process?' })).toBeInTheDocument()
  fireEvent.click(within(reopened).getByRole('button', { name: 'Abandon process' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('deletes the client with its complete entity snapshot', async () => {
  const first = { id: '477751f2-1142-4283-a3c0-387f8aa45fbd', name: 'north', client_group: 'sample_group', client_group_display_name: 'Sample Group', status: 'active', metadata: { tier: 'sandbox' }, environments: ['sandbox'] }
  const second = { ...first, id: '00000000-0000-4000-8000-000000000002', name: 'south' }
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = String(input)
    if (path.endsWith('/clients/groups')) return Response.json(accessibleGroups)
    if (path.includes('/groups/sample_group/impact')) return Response.json({ group: 'sample_group', display_name: 'Sample Group', entities: [{ id: first.id, name: 'north' }, { id: second.id, name: 'south' }] })
    if (path.includes('/groups/sample_group') && init?.method === 'DELETE') return Response.json({ status: 'deleted' })
    return Response.json([first, second])
  })
  render(<MemoryRouter><ClientListPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Client actions for Sample Group' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Delete client' }))
  const dialog = await screen.findByRole('dialog', { name: 'Delete client' })
  const confirmation = within(dialog).getByLabelText(/Type Sample Group to confirm/)
  fireEvent.keyDown(confirmation, { key: 'Enter' })
  expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
  fireEvent.change(confirmation, { target: { value: 'Sample Group' } })
  fireEvent.keyDown(confirmation, { key: 'Enter' })
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/groups/sample_group'), expect.objectContaining({ method: 'DELETE' })))
  const request = fetchMock.mock.calls.find(([, init]) => init?.method === 'DELETE')?.[1]
  expect(JSON.parse(String(request?.body))).toMatchObject({ expected_entity_ids: [first.id, second.id], selected_entity_ids: [first.id, second.id] })
})

it('moves one selected entity and leaves the client when other entities remain', async () => {
  const first = { id: '477751f2-1142-4283-a3c0-387f8aa45fbd', name: 'north', client_group: 'sample_group', status: 'active', metadata: { tier: 'sandbox' }, environments: ['sandbox'] }
  const second = { ...first, id: '00000000-0000-4000-8000-000000000002', name: 'south' }
  const target = { ...first, id: '00000000-0000-4000-8000-000000000003', name: 'west', client_group: 'target_group' }
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const path = String(input)
    if (path.endsWith('/clients/groups')) return Response.json(accessibleGroups)
    if (path.includes('/groups/sample_group/impact')) return Response.json({ group: 'sample_group', display_name: null, entities: [{ id: first.id, name: 'north' }, { id: second.id, name: 'south' }] })
    if (path.includes('/groups/sample_group/move')) return Response.json({ status: 'moved' })
    return Response.json([first, second, target])
  })
  render(<MemoryRouter><ClientListPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Client actions for Sample Group' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Move entities' }))
  const dialog = await screen.findByRole('dialog', { name: 'Move entities' })
  expect(within(dialog).queryByRole('button', { name: 'Delete client and all entities' })).not.toBeInTheDocument()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Select North' }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Destination client Choose a client' }))
  fireEvent.click(within(dialog).getByRole('option', { name: 'Target Group' }))
  expect(within(dialog).getByRole('button', { name: 'Move 1 entity' })).toHaveClass('icon-first-action')
  expect(within(dialog).getByRole('button', { name: 'Move 1 entity' }).querySelector('.lucide-check')).toBeInTheDocument()
  await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Move 1 entity' })).toHaveFocus())
  await userEvent.keyboard('{Enter}')
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/groups/sample_group/move'), expect.objectContaining({ method: 'POST' })))
  const request = fetchMock.mock.calls.find(([input]) => String(input).includes('/groups/sample_group/move'))?.[1]
  expect(JSON.parse(String(request?.body))).toMatchObject({ destination_group: 'target_group', expected_entity_ids: [first.id, second.id], selected_entity_ids: [first.id] })
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Move entities' })).not.toBeInTheDocument())
})

it('returns to deletion with a fresh entity snapshot after an intermediate move', async () => {
  const first = { id: '477751f2-1142-4283-a3c0-387f8aa45fbd', name: 'north', client_group: 'sample_group', status: 'active', metadata: { tier: 'sandbox' }, environments: ['sandbox'] }
  const second = { ...first, id: '00000000-0000-4000-8000-000000000002', name: 'south' }
  const target = { ...first, id: '00000000-0000-4000-8000-000000000003', name: 'west', client_group: 'target_group' }
  let entities = [first, second, target]
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = String(input)
    if (path.endsWith('/clients/groups')) return Response.json([
      { name: 'sample_group', display_name: 'Sample Group', entity_count: entities.filter((item) => item.client_group === 'sample_group').length },
      { name: 'target_group', display_name: 'Target Group', entity_count: entities.filter((item) => item.client_group === 'target_group').length },
    ])
    if (path.includes('/groups/sample_group/impact')) return Response.json({ group: 'sample_group', display_name: 'Sample Group', entities: entities.filter((item) => item.client_group === 'sample_group').map(({ id, name }) => ({ id, name })) })
    if (path.includes('/groups/sample_group/move') && init?.method === 'POST') {
      const body = JSON.parse(String(init.body))
      entities = entities.map((item) => body.selected_entity_ids.includes(item.id) ? { ...item, client_group: body.destination_group } : item)
      return Response.json({ status: 'moved' })
    }
    if (path.endsWith('/groups/sample_group') && init?.method === 'DELETE') return Response.json({ status: 'deleted' })
    return Response.json(entities)
  })
  render(<MemoryRouter><ClientListPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Client actions for Sample Group' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Delete client' }))
  const dialog = await screen.findByRole('dialog', { name: 'Delete client' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Move some or all entities instead' }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Select North' }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Destination client Choose a client' }))
  fireEvent.click(within(dialog).getByRole('option', { name: 'Target Group' }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Move 1 entity' }))
  await waitFor(() => expect(within(dialog).getByRole('heading', { name: 'Delete client' })).toBeInTheDocument())
  expect(within(dialog).getByText(/all 1 associated entity/)).toBeInTheDocument()
  expect(within(dialog).getByRole('status')).toHaveTextContent('1 entity moved to Target Group.')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
  expect(within(dialog).getByText(/entities already moved will stay/)).toBeInTheDocument()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Keep working' }))
  const confirmation = within(dialog).getByLabelText(/Type Sample Group to confirm/)
  expect(confirmation).toHaveValue('')
  fireEvent.change(confirmation, { target: { value: 'Sample Group' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete client and all entities' }))
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/groups/sample_group'), expect.objectContaining({ method: 'DELETE' })))
  const deleteRequest = fetchMock.mock.calls.find(([input, init]) => String(input).endsWith('/groups/sample_group') && init?.method === 'DELETE')?.[1]
  expect(JSON.parse(String(deleteRequest?.body))).toEqual({ expected_entity_ids: [second.id], selected_entity_ids: [second.id] })
})
