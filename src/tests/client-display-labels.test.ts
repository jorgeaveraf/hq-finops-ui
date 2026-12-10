import { describe, expect, it } from 'vitest'
import type { QboClient } from '../modules/qbo/api/qboGatewayClient'
import { formatClientGroup, getClientName } from '../modules/qbo/utils'

const mfny: QboClient = {
  id: '1fec4592-e81b-45b1-97e2-8a1e27e87e89',
  name: 'mfny_1',
  client_group: 'mfny_1',
  client_group_display_name: 'MFNY',
  status: 'active',
  metadata: null,
  environments: ['prod'],
}

describe('client display labels', () => {
  it('shows a readable entity fallback and the MFNY client alias separately', () => {
    expect(formatClientGroup(mfny.client_group, mfny.client_group_display_name)).toBe('MFNY')
    expect(getClientName(mfny)).toBe('Mfny 1')
    expect(mfny.name).toBe('mfny_1')
    expect(mfny.client_group).toBe('mfny_1')
  })

  it('keeps the internal entity name while formatting its visible fallback', () => {
    const renamed = { ...mfny, name: 'mfny', client_group: 'mfny' }
    expect(formatClientGroup(renamed.client_group, renamed.client_group_display_name)).toBe('MFNY')
    expect(getClientName(renamed)).toBe('Mfny')
    expect(renamed.name).toBe('mfny')
    expect(renamed.client_group).toBe('mfny')
  })

  it('does not rename another entity with the same saved name', () => {
    expect(getClientName({ ...mfny, id: '00000000-0000-4000-8000-000000000001' })).toBe('Mfny 1')
    expect(getClientName({ ...mfny, id: '00000000-0000-4000-8000-000000000001', name: 'mfny' })).toBe('Mfny')
    expect(getClientName({ ...mfny, display_name: 'MFNY 1' })).toBe('MFNY 1')
    expect(getClientName({ ...mfny, name: 'ACS MA' })).toBe('ACS MA')
    expect(getClientName({ ...mfny, name: 'field_operations' })).toBe('Field Operations')
    expect(formatClientGroup('nova_farms')).toBe('Nova Farms')
    expect(formatClientGroup('acs', 'ACS')).toBe('ACS')
    expect(formatClientGroup('mfny')).toBe('Mfny')
  })
})
