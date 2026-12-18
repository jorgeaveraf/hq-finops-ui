import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from './useAuth'

export function RequireServiceKeysManage() {
  const { access } = useAuth()
  const permitted = access?.user.role === 'Admin' && access.effective_grants.some((grant) =>
    grant.operation === 'service_keys.manage' && !grant.client_id && !grant.environment)
  return permitted ? <Outlet /> : <Navigate to="/access" replace />
}
