import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { ClientListPage } from '../modules/qbo/pages/ClientListPage'
import { CreateClientPage } from '../modules/qbo/pages/CreateClientPage'
import type { QboClient, QboClientGroup } from '../modules/qbo/api/qboGatewayClient'

afterEach(() => vi.restoreAllMocks())

const empty: QboClientGroup = { name: 'test5', display_name: 'TEST5', entity_count: 0, created_at: '2026-12-03T00:00:00Z' }
const entity: QboClient = { id: '477751f2-1142-4283-a3c0-387f8aa45fbd', name: 'test_5', client_group: 'source', status: 'active', metadata: { tier: 'sandbox' }, environments: ['sandbox'] }

function renderList(entry = '/qbo/clients', readOnly = false) {
  render(<MemoryRouter initialEntries={[entry]}><Routes>
    <Route path="/qbo/clients" element={<ClientListPage readOnly={readOnly} />}>
      <Route path="new" element={<CreateClientPage />} />
    </Route>
    <Route path="/qbo/clients/:id" element={<p>Entity created</p>} />
  </Routes></MemoryRouter>)
}

function mockState(initialEntities: QboClient[] = [], initialGroups: QboClientGroup[] = [empty]) {
  let entities = [...initialEntities]
  let groups = [...initialGroups]
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = String(input)
    if (path.endsWith('/clients/groups')) return Response.json(groups)
    if (path.includes('/impact')) return Response.json({ group: 'source', entities: entities.filter((item) => path.includes(`/groups/${item.client_group}/`)) })
    if (path.includes('/groups/') && init?.method === 'DELETE') {
      groups = groups.filter((group) => !path.endsWith(`/${group.name}`))
      return Response.json({ status: 'ok' })
    }
    if (path.endsWith('/move')) {
      const payload = JSON.parse(String(init?.body))
      entities = entities.map((item) => payload.selected_entity_ids.includes(item.id) ? { ...item, client_group: payload.destination_group } : item)
      groups = groups.map((group) => ({ ...group, entity_count: entities.filter((item) => item.client_group === group.name).length }))
      return Response.json({ status: 'ok' })
    }
    if (path.endsWith('/clients') && init?.method === 'POST') return Response.json({ ...entity, ...JSON.parse(String(init.body)) }, { status: 201 })
    if (path.includes('/clients?')) return Response.json(entities)
    throw new Error(`Unexpected request: ${path}`)
  })
}

it('shows an empty client and creates an entity in that same client', async () => {
  const fetchMock = mockState()
  renderList('/qbo/clients?sort=created-desc')
  expect(await screen.findByRole('button', { name: 'TEST5, 0 entities' })).toBeInTheDocument()
  expect(screen.getByText('No entities yet')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('link', { name: 'Add entity to TEST5' }))
  const dialog = await screen.findByRole('dialog', { name: 'Create entity' })
  expect(within(dialog).getByRole('button', { name: 'Client TEST5' })).toBeEnabled()
  fireEvent.change(within(dialog).getByLabelText('Entity name'), { target: { value: 'New Entity' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Environment Select environment' }))
  fireEvent.click(within(dialog).getByRole('option', { name: 'Sandbox' }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create entity' }))
  expect(await screen.findByText('Entity created')).toBeInTheDocument()
  const request = fetchMock.mock.calls.find(([path, init]) => String(path).endsWith('/clients') && init?.method === 'POST')
  expect(JSON.parse(String(request?.[1]?.body))).toMatchObject({ name: 'new_entity', client_group: 'test5' })
})

it('includes empty clients in the client picker and rejects recreating their normalized name', async () => {
  mockState()
  renderList('/qbo/clients/new')
  const dialog = await screen.findByRole('dialog', { name: 'Create entity' })
  const client = within(dialog).getByRole('button', { name: 'Client Select a client' })
  await waitFor(() => expect(client).toBeEnabled())
  fireEvent.click(client)
  expect(within(dialog).getByRole('option', { name: 'TEST5' })).toBeInTheDocument()
  fireEvent.click(within(dialog).getByRole('option', { name: 'Create a new client' }))
  fireEvent.change(within(dialog).getByLabelText('Client name'), { target: { value: 'test5' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create entity' }))
  expect(within(dialog).getByText('This client already exists. Select it from the list instead.')).toBeInTheDocument()
})

it('keeps the source client visible after moving its last entity to an empty client', async () => {
  const fetchMock = mockState([entity], [empty, { ...empty, name: 'source', display_name: 'Source', entity_count: 1 }])
  renderList()
  fireEvent.click(await screen.findByRole('button', { name: 'Client actions for Source' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Move entities' }))
  const dialog = await screen.findByRole('dialog', { name: 'Move entities' })
  fireEvent.click(await within(dialog).findByRole('button', { name: 'Select all' }))
  expect(within(dialog).getByText(/This client will remain empty/)).toBeInTheDocument()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Destination client Choose a client' }))
  fireEvent.click(within(dialog).getByRole('option', { name: 'TEST5' }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Move 1 entity' }))
  expect(await screen.findByRole('button', { name: 'Source, 0 entities' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'TEST5, 1 entity' })).toBeInTheDocument()
  expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
})

it('requires explicit confirmation to delete an empty client', async () => {
  const fetchMock = mockState()
  renderList()
  fireEvent.click(await screen.findByRole('button', { name: 'Client actions for TEST5' }))
  expect(screen.queryByRole('menuitem', { name: 'Move entities' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('menuitem', { name: 'Delete client' }))
  const dialog = await screen.findByRole('dialog', { name: 'Delete client' })
  const confirmation = await within(dialog).findByLabelText(/Type TEST5 to confirm/)
  const submit = within(dialog).getByRole('button', { name: 'Delete client and all entities' })
  expect(submit).toBeDisabled()
  expect(within(dialog).getByText('This permanently deletes TEST5. This client has no entities.')).toBeInTheDocument()
  fireEvent.change(confirmation, { target: { value: 'TEST5' } })
  fireEvent.click(submit)
  expect(await screen.findByText('Client TEST5 deleted.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'TEST5, 0 entities' })).not.toBeInTheDocument()
  const request = fetchMock.mock.calls.find(([, init]) => init?.method === 'DELETE')
  expect(JSON.parse(String(request?.[1]?.body))).toEqual({ expected_entity_ids: [], selected_entity_ids: [] })
})

it('filters empty clients by client name without labeling them as disconnected entities', async () => {
  mockState()
  renderList()
  const search = await screen.findByPlaceholderText('Entity or client')
  fireEvent.change(search, { target: { value: 'test5' } })
  expect(screen.getByRole('button', { name: 'TEST5, 0 entities' })).toBeInTheDocument()
  fireEvent.change(search, { target: { value: 'missing' } })
  expect(screen.queryByRole('button', { name: 'TEST5, 0 entities' })).not.toBeInTheDocument()
  fireEvent.change(search, { target: { value: '' } })
  fireEvent.click(screen.getByRole('button', { name: 'More filters' }))
  fireEvent.click(screen.getByRole('button', { name: 'QuickBooks connection All connection states' }))
  fireEvent.click(screen.getByRole('option', { name: 'Unavailable' }))
  expect(screen.queryByRole('button', { name: 'TEST5, 0 entities' })).not.toBeInTheDocument()
})

it('does not request administrative group data for read-only users', async () => {
  const fetchMock = mockState()
  renderList('/qbo/clients', true)
  expect(await screen.findByText('No permitted entities are available.')).toBeInTheDocument()
  expect(fetchMock.mock.calls.some(([path]) => String(path).endsWith('/clients/groups'))).toBe(false)
})
