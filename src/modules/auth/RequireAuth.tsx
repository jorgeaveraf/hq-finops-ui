import type { PropsWithChildren } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './useAuth'

export function RequireAuth({ children }: PropsWithChildren) {
  const { isAuthenticated, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) return <p className="p-8 text-sm text-slate-600">Checking session...</p>

  if (!isAuthenticated) {
    const next = location.pathname === '/mcp/consent' ? `${location.pathname}${location.search}` : null
    return <Navigate to={next ? `/login?next=${encodeURIComponent(`/automations${next}`)}` : '/login'} replace state={{ from: location.pathname }} />
  }

  return children
}
