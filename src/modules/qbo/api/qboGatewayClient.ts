import { apiRequest } from '../../../api/finopsApi'

export type QboEnvironment = 'prod' | 'sandbox'
export type QboConnectionState = 'connected' | 'reconnect-needed' | 'unavailable'

export type QboConnection = {
  environment: QboEnvironment
  is_connected: boolean | null
  connection_checked_at: string | null
  realm_id: string | null
}

export type QboClient = {
  id: string
  source?: 'demo'
  name: string
  display_name?: string | null
  client_group: string | null
  client_group_display_name?: string | null
  status: string
  created_at?: string | null
  metadata: Record<string, unknown> | null
  environments: QboEnvironment[]
  connections?: QboConnection[]
  connection_state?: QboConnectionState
}

export type CreateClientPayload = {
  entityName: string
  entityDisplayName?: string
  clientGroup: string
  clientGroupDisplayName?: string
  environment: QboEnvironment
  extraFields?: Record<string, unknown>
}

export type QboReconnectResponse = {
  client_id: string
  environment: QboEnvironment | string
  redirect_url?: string
  share_url?: string
  message?: string
  request_id?: string
}

export async function fetchReconnectLink(params: { clientId: string; environment: QboEnvironment | string }) {
  const query = new URLSearchParams({ environment: params.environment })
  return apiRequest<QboReconnectResponse>(`/clients/${params.clientId}/reconnect?${query}`)
}

export async function listClients(clientGroup?: string, includeConnectionStatus = false): Promise<QboClient[]> {
  const params = new URLSearchParams()
  if (clientGroup) params.set('client_group', clientGroup)
  if (includeConnectionStatus) params.set('connection_status', '1')
  const query = params.size ? `?${params}` : ''
  return apiRequest<QboClient[]>(`/clients${query}`)
}

export async function getClient(clientId: string): Promise<QboClient> {
  return apiRequest<QboClient>(`/clients/${clientId}`)
}

export type QboClientGroup = {
  name: string
  display_name: string | null
  entity_count: number
  created_at: string | null
}

export async function listClientGroups(): Promise<QboClientGroup[]> {
  return apiRequest<QboClientGroup[]>('/clients/groups')
}

export async function updateClientStatus(clientId: string, status: 'active' | 'inactive'): Promise<QboClient> {
  return apiRequest<QboClient>(`/clients/${clientId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  })
}

export async function updateClientDetails(clientId: string, name: string, clientGroup: string): Promise<QboClient> {
  return apiRequest<QboClient>(`/clients/${clientId}`, {
    method: 'PATCH',
    body: JSON.stringify({ name, client_group: clientGroup }),
  })
}

export async function deleteClient(clientId: string): Promise<void> {
  await apiRequest(`/clients/${clientId}`, { method: 'DELETE' })
}

export type ClientGroupImpact = {
  group: string
  display_name: string | null
  entities: { id: string; name: string; display_name?: string | null; connection_state?: string | null }[]
}

export async function getClientGroupImpact(group: string): Promise<ClientGroupImpact> {
  return apiRequest<ClientGroupImpact>(`/clients/groups/${encodeURIComponent(group)}/impact`)
}

export async function moveClientGroup(group: string, destination: string, expectedIds: string[], selectedIds: string[]): Promise<void> {
  await apiRequest(`/clients/groups/${encodeURIComponent(group)}/move`, {
    method: 'POST',
    body: JSON.stringify({ destination_group: destination, expected_entity_ids: expectedIds, selected_entity_ids: selectedIds }),
  })
}

export async function deleteClientGroup(group: string, expectedIds: string[], selectedIds: string[]): Promise<void> {
  await apiRequest(`/clients/groups/${encodeURIComponent(group)}`, {
    method: 'DELETE',
    body: JSON.stringify({ expected_entity_ids: expectedIds, selected_entity_ids: selectedIds }),
  })
}

export async function createClient(payload: CreateClientPayload, idempotencyKey: string = crypto.randomUUID()): Promise<QboClient> {
  return apiRequest<QboClient>('/clients', {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({
      name: payload.entityName,
      ...(payload.entityDisplayName ? { display_name: payload.entityDisplayName } : {}),
      client_group: payload.clientGroup,
      ...(payload.clientGroupDisplayName ? { client_group_display_name: payload.clientGroupDisplayName } : {}),
      metadata: { ...(payload.extraFields || {}), tier: payload.environment },
    }),
  })
}

export function describeGatewayError(error: unknown, fallback = 'Unable to reach FinOps API') {
  if (error instanceof Error) return error.message
  return fallback
}
