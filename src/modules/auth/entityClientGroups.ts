import type { QboClient } from '../qbo/api/qboGatewayClient'
import { formatClientGroup, getClientName } from '../qbo/utils'

type GroupedEntity = Pick<QboClient, 'client_group' | 'client_group_display_name'>

export const entityClientName = (entity: GroupedEntity) => formatClientGroup(entity.client_group, entity.client_group_display_name)
export const entityWithClient = (entity: QboClient) => `${getClientName(entity)} · ${entityClientName(entity)}`
export const matchesEntityOrClient = (entity: QboClient, search: string) => entityWithClient(entity).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()) || entity.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
export const disambiguatedEntityName = (entity: QboClient, entities: QboClient[]) => {
  const peers = entities.filter((item) => getClientName(item) === getClientName(entity))
  if (peers.length === 1) return getClientName(entity)
  const label = entityWithClient(entity)
  return peers.some((item) => item.id !== entity.id && entityWithClient(item) === label) ? `${label} · ${entity.id.slice(0, 8)}` : label
}

export function groupEntitiesByClient<T extends GroupedEntity>(entities: T[]) {
  const groups = new Map<string, { label: string; entities: T[] }>()
  for (const entity of entities) {
    const key = entity.client_group || 'unassigned'
    const group = groups.get(key) ?? { label: entityClientName(entity), entities: [] }
    group.entities.push(entity)
    groups.set(key, group)
  }
  return [...groups.entries()].map(([key, value]) => ({ key, ...value }))
}
