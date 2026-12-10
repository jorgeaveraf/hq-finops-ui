import { StrictMode } from 'react'
import { render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../modules/auth/AuthContext'
import { SlackConnection } from '../modules/auth/SlackConnection'

afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/automations/access')
})

it.each([
  '/automations/access?slack_linked=profile',
  '/automations/access?slack_link_ready=profile',
])('shows the connected Slack account in StrictMode from %s', async (path) => {
  window.history.replaceState(null, '', path)
  let connected = path.includes('slack_linked')
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const path = String(input)
    if (path.endsWith('/slack/status')) return Response.json({ configured: true, connected, user: connected ? { name: 'Jorge Vera', email: 'jorge@example.test' } : null })
    if (path.endsWith('/slack/pending')) return connected ? new Response('{}', { status: 404 })
      : Response.json({ user: { name: 'Jorge Vera', email: 'jorge@example.test' }, teamId: 'T12345678', shareToken: null })
    if (path.endsWith('/slack/confirm')) { connected = true; return Response.json({ user: { name: 'Jorge Vera', email: 'jorge@example.test' } }) }
    throw new Error(`Unexpected request: ${path}`)
  })
  const auth = { user: { name: 'Jorge Vera', email: 'jorge@example.test' } } as AuthContextValue
  render(<StrictMode><AuthContext.Provider value={auth}><SlackConnection /></AuthContext.Provider></StrictMode>)
  expect(await screen.findByRole('button', { name: 'Disconnect Slack' })).toBeInTheDocument()
  expect(screen.getByText(/Connected as/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Link Slack account' })).not.toBeInTheDocument()
})
