import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, it, vi } from 'vitest'
import { ClientListPage } from '../modules/qbo/pages/ClientListPage'
import { ClientDetailPage } from '../modules/qbo/pages/ClientDetailPage'
import { ReconnectButton } from '../modules/qbo/components/ReconnectButton'
import { AuthContext, type AuthContextValue } from '../modules/auth/AuthContext'

vi.mock('../modules/qbo/api/qboGatewayClient', async (importOriginal) => ({
  ...await importOriginal<typeof import('../modules/qbo/api/qboGatewayClient')>(),
  listClientGroups: async () => [],
}))

const id = '477751f2-1142-4283-a3c0-387f8aa45fbd'
const summary = { id, name: 'Sample Client A', client_group: 'sample_group', status: 'active', metadata: { tier: 'sandbox' }, environments: ['sandbox'] }
const detail = {
  ...summary,
  created_at: '2025-11-06T03:49:05.703363Z',
  connections: [{ environment: 'sandbox', is_connected: true, connection_checked_at: '2026-10-21T22:49:48.091203Z', realm_id: '9341455571857172' }],
}
const disconnected = {
  ...summary,
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Sample Client B',
}
const unchecked = {
  ...summary,
  id: '00000000-0000-4000-8000-000000000002',
  name: 'Sample Client C',
  client_group: 'another_group',
}
const unavailable = {
  ...summary,
  id: '00000000-0000-4000-8000-000000000003',
  name: 'Sample Client D',
  client_group: null,
}
const noCredential = {
  ...summary,
  id: '00000000-0000-4000-8000-000000000004',
  name: 'Sample Client E',
  environments: [],
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

function chooseFilter(label: string, option: string) {
  if (label === 'Created' || label === 'QuickBooks connection') {
    const more = screen.getByRole('button', { name: /More filters/ })
    if (more.getAttribute('aria-expanded') === 'false') fireEvent.click(more)
  }
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${label} `) }))
  fireEvent.click(within(screen.getByRole('listbox', { name: label })).getByRole('option', { name: option }))
}

describe('FinOps client connection display', () => {
  it('prepares the HTTPS authorization URL before offering open, copy, Slack and email', async () => {
    const open = vi.spyOn(window, 'open')
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }))
    const gatewayUrl = 'https://appcenter.intuit.com/connect/oauth2?state=fixture'
    const shareUrl = `${window.location.origin}/automations/api/qbo/share/${'a'.repeat(32)}`
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      client_id: id, environment: 'sandbox', redirect_url: gatewayUrl, share_url: shareUrl,
    }), { status: 200 }))
    const auth = { user: { name: 'HQ Accounting', email: 'accounting@headquarters.co' } } as AuthContextValue
    render(<AuthContext.Provider value={auth}><ReconnectButton clientId={id} entityName="Sample entity" environment="sandbox" mode="connect" /></AuthContext.Provider>)
    fireEvent.click(screen.getByRole('button', { name: 'Connect QuickBooks' }))
    expect(screen.getByRole('status')).toHaveTextContent('Getting your QuickBooks link')
    expect(screen.queryByRole('link', { name: 'Open QuickBooks' })).not.toBeInTheDocument()
    expect(open).not.toHaveBeenCalled()
    expect(await screen.findByRole('link', { name: 'Open QuickBooks' })).toHaveAttribute('href', gatewayUrl)
    expect(screen.getByRole('heading', { name: 'Connect QuickBooks' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Connection options' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open QuickBooks' })).not.toHaveClass('bg-hq-teal/5')
    expect(screen.getByText('Share link expires in 24 hours')).toBeInTheDocument()
    for (const name of ['Open QuickBooks', 'Copy link', 'Review Slack invitation', 'Review Gmail invitation']) {
      expect(screen.getByRole(name === 'Open QuickBooks' ? 'link' : 'button', { name })).toHaveClass('connection-option')
    }
    expect(within(screen.getByRole('group', { name: 'Connection options' })).getAllByText(/^(Open|Copy|Slack|Gmail)$/)).toHaveLength(4)
    expect(screen.getByRole('button', { name: 'Review Gmail invitation' }).querySelector('img')?.getAttribute('src')).toMatch(/^data:image\/svg\+xml/)
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Review Slack invitation' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Review Gmail invitation' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(shareUrl))
    expect(await screen.findByRole('status')).toHaveTextContent('Link copied to clipboard.')
    expect(screen.getByRole('status')).toHaveClass('bg-hq-teal/5')
    expect(screen.getByRole('button', { name: 'Copy link' })).toHaveClass('bg-hq-teal/5')
  })

  it('rejects a local mock authorization URL even when marked as mock', async () => {
    const localUrl = `${window.location.origin}/automations/qbo/clients/${id}/mock-authorize`
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      client_id: id, environment: 'sandbox', redirect_url: localUrl, mock: true,
    }), { status: 200 }))
    render(<ReconnectButton clientId={id} environment="sandbox" mode="connect" />)
    fireEvent.click(screen.getByRole('button', { name: 'Connect QuickBooks' }))
    expect(await screen.findByText('The QuickBooks authorization link is invalid.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Open QuickBooks' })).not.toBeInTheDocument()
  })

  it('previews a Slack invitation, selects a person, and sends only after confirmation', async () => {
    const shareUrl = `${window.location.origin}/automations/api/qbo/share/${'a'.repeat(32)}`
    const message = `*Connect QuickBooks for Sample Entity*\n\nSign in to QuickBooks using the link below.\n\n<${shareUrl}|Connect QuickBooks>\n\n_This link expires in 24 hours._`
    const blocks = [
      { type: 'header', text: { type: 'plain_text', text: 'Connect QuickBooks for Sample Entity' } },
      { type: 'section', text: { type: 'plain_text', text: 'Sign in and select the company whose accounting data you want to connect to HeadQuarters.' } },
      { type: 'divider' },
      { type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: 'Connect QuickBooks' }, style: 'primary', url: shareUrl, action_id: 'open_qbo_connection' }] },
      { type: 'context', elements: [{ type: 'plain_text', text: 'Link expires 24 hours after it was created.' }] },
    ]
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const path = String(input)
      const result = path.includes('/slack/status') ? { configured: true, connected: true, channelsConnected: true, user: { name: 'Test User', email: 'user@example.test' } }
        : path.includes('/slack/preview') ? { text: message, blocks, nonce: 'nonce-1' }
          : path.includes('/slack/people') ? { people: [{ id: 'U87654321', name: 'Recipient', email: 'recipient@example.test' }] }
            : path.includes('/slack/channels') ? { channels: [{ id: 'C87654321', name: 'customer-onboarding', private: false }] }
            : path.includes('/slack/send') ? { permalink: 'https://headquarters.slack.com/archives/D123/p123' }
              : { client_id: id, environment: 'sandbox', redirect_url: 'https://appcenter.intuit.com/connect/oauth2?state=fixture', share_url: shareUrl }
      return new Response(JSON.stringify(result), { status: 200 })
    })
    render(<ReconnectButton clientId={id} entityName="Sample entity" environment="sandbox" mode="connect" />)
    fireEvent.click(screen.getByRole('button', { name: 'Connect QuickBooks' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Review Slack invitation' }))
    expect(await screen.findByRole('heading', { name: 'Review Slack invitation' })).toBeInTheDocument()
    expect(screen.getByText('Test User', { exact: false })).toBeInTheDocument()
    expect(screen.getByText('Click the highlighted name to edit it.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Name shown to recipient' })).toHaveTextContent('Sample Entity')
    expect(screen.getByRole('link', { name: 'Connect QuickBooks' })).toHaveAttribute('href', shareUrl)
    expect(screen.getByText('Link expires 24 hours after it was created.')).toBeInTheDocument()
    expect(screen.queryByText('[Sample Entity]')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/slack/send'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('status')).toHaveTextContent('Slack invitation draft created. No message was sent.')
    fireEvent.click(screen.getByRole('button', { name: 'Review Slack invitation' }))
    expect(await screen.findByRole('heading', { name: 'Review Slack invitation' })).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText('Search Slack people'), { target: { value: 'rec' } })
    fireEvent.click(await screen.findByRole('button', { name: /Recipient recipient@example.test/ }))
    expect(screen.getByPlaceholderText('Search Slack people')).toHaveValue('Recipient')
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send' })).toHaveFocus())
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByText('Invitation sent in Slack.', { exact: false })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Connect QuickBooks' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View message' })).toHaveAttribute('href', 'https://headquarters.slack.com/archives/D123/p123')
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    fireEvent.click(screen.getByRole('dialog'))
    expect(screen.getByRole('heading', { name: 'Connect QuickBooks' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('heading', { name: 'Connect QuickBooks' })).not.toBeInTheDocument()
    expect(fetchMock.mock.calls.filter(([input]) => String(input).includes('/slack/send'))).toHaveLength(1)
  })

  it('opens the Slack invitation review after authorization without another linking step', async () => {
    const token = 'a'.repeat(32)
    const shareUrl = `${window.location.origin}/automations/api/qbo/share/${token}`
    sessionStorage.setItem(`finops-slack-pending-${id}`, JSON.stringify({ environment: 'sandbox', url: 'https://appcenter.intuit.com/connect/oauth2?state=fixture', shareUrl, error: null }))
    window.history.replaceState(null, '', `/automations/qbo/clients/${id}?slack_linked=${token}`)
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const path = String(input)
      const result = path.includes('/slack/status') ? { configured: true, connected: true, channelsConnected: true, user: { name: 'Slack User', email: 'slack@example.test' } }
          : path.includes('/slack/preview') ? { text: `*Connect QuickBooks for Sample Entity*\n<${shareUrl}|Connect QuickBooks>`, nonce: 'nonce-1', entityName: 'Sample Entity' }
            : { user: { name: 'Slack User', email: 'slack@example.test' } }
      return new Response(JSON.stringify(result), { status: 200 })
    })
    const auth = { user: { name: 'Test User', email: 'test@headquarters.co' } } as AuthContextValue
    render(<AuthContext.Provider value={auth}><ReconnectButton clientId={id} environment="sandbox" mode="connect" /></AuthContext.Provider>)
    expect(await screen.findByRole('heading', { name: 'Review Slack invitation' })).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/slack/confirm'))).toBe(false)
    window.history.replaceState(null, '', '/')
  })

  it('finishes a previously pending Slack authorization without another click', async () => {
    const token = 'b'.repeat(32)
    const shareUrl = `${window.location.origin}/automations/api/qbo/share/${token}`
    sessionStorage.setItem(`finops-slack-pending-${id}`, JSON.stringify({ environment: 'sandbox', url: 'https://appcenter.intuit.com/connect/oauth2?state=fixture', shareUrl, error: null }))
    window.history.replaceState(null, '', `/automations/qbo/clients/${id}?slack_link_ready=${token}`)
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const path = String(input)
      const result = path.includes('/slack/pending') ? { shareToken: token }
        : path.includes('/slack/status') ? { configured: true, connected: true, channelsConnected: true, user: { name: 'Slack User', email: 'slack@example.test' } }
          : path.includes('/slack/preview') ? { text: `Connect QuickBooks ${shareUrl}`, nonce: 'nonce-legacy', entityName: 'Entity' }
          : {}
      return new Response(JSON.stringify(result), { status: 200 })
    })
    render(<ReconnectButton clientId={id} environment="sandbox" mode="connect" />)
    expect(await screen.findByRole('heading', { name: 'Review Slack invitation' })).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/slack/confirm'))).toBe(true)
    window.history.replaceState(null, '', '/')
  })

  it('previews the same Slack invitation for a selected channel and sends only after confirmation', async () => {
    const shareUrl = `${window.location.origin}/automations/api/qbo/share/${'a'.repeat(32)}`
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const path = String(input)
      const result = path.includes('/slack/status') ? { configured: true, connected: true, channelsConnected: true, user: { name: 'Test User', email: 'user@example.test' } }
        : path.includes('/slack/preview') ? { text: `*Connect QuickBooks to HeadQuarters*\n<${shareUrl}|Connect QuickBooks>`, nonce: 'nonce-2' }
          : path.includes('/slack/channels') ? { channels: [{ id: 'C87654321', name: 'customer-onboarding', private: false }] }
            : path.includes('/slack/send') ? { permalink: 'https://headquarters.slack.com/archives/C87654321/p123' }
              : { client_id: id, environment: 'sandbox', redirect_url: 'https://appcenter.intuit.com/connect/oauth2?state=fixture', share_url: shareUrl }
      return new Response(JSON.stringify(result), { status: 200 })
    })
    render(<ReconnectButton clientId={id} entityName="Sample entity" environment="sandbox" mode="connect" />)
    fireEvent.click(screen.getByRole('button', { name: 'Connect QuickBooks' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Review Slack invitation' }))
    expect(await screen.findByRole('heading', { name: 'Review Slack invitation' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Channel' }))
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
    fireEvent.change(screen.getByPlaceholderText('Search your Slack channels'), { target: { value: 'customer' } })
    fireEvent.click(await screen.findByRole('button', { name: 'customer-onboarding' }))
    expect(screen.getByPlaceholderText('Search your Slack channels')).toHaveValue('customer-onboarding')
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await screen.findByText('Invitation sent in Slack.', { exact: false })
    expect(screen.getByRole('heading', { name: 'Connect QuickBooks' })).toBeInTheDocument()
    const send = fetchMock.mock.calls.find(([input]) => String(input).includes('/slack/send'))
    expect(JSON.parse(String(send?.[1]?.body))).toEqual({ nonce: 'nonce-2', channelId: 'C87654321' })
  })

  it('shows the server email preview and requires a recipient before sending', async () => {
    const shareUrl = `${window.location.origin}/automations/api/qbo/share/${'a'.repeat(32)}`
    const message = { subject: 'Connect QuickBooks to HeadQuarters', text: `Open ${shareUrl}`, html: `<p>HeadQuarters invitation <a href="${shareUrl}">Connect QuickBooks</a></p>` }
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => new Response(JSON.stringify(
      String(input).includes('/gmail/preview')
        ? { from: 'accounting@headquarters.co', ...message }
        : { client_id: id, environment: 'sandbox', redirect_url: 'https://appcenter.intuit.com/connect/oauth2?state=fixture', share_url: shareUrl },
    ), { status: 200 }))
    const auth = { user: { name: 'HQ Accounting', email: 'accounting@headquarters.co' } } as AuthContextValue
    render(<AuthContext.Provider value={auth}><ReconnectButton clientId={id} entityName="Sample entity" environment="sandbox" mode="connect" /></AuthContext.Provider>)
    fireEvent.click(screen.getByRole('button', { name: 'Connect QuickBooks' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Review Gmail invitation' }))
    expect(await screen.findByRole('heading', { name: 'Review email invitation' })).toBeInTheDocument()
    expect(screen.getByText('accounting@headquarters.co')).toHaveClass('px-3.5')
    expect(screen.getByRole('textbox', { name: 'Subject' })).toHaveValue(message.subject)
    expect(screen.getByTitle('Email invitation preview')).toHaveAttribute('srcdoc', expect.stringContaining(message.html))
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('To'), { target: { value: 'customer@example.com' } })
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
    fireEvent.change(screen.getByRole('textbox', { name: 'Subject' }), { target: { value: 'QuickBooks access for the team' } })
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
    expect(screen.getByRole('dialog')).toHaveClass('max-h-[calc(100dvh-2rem)]')
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/gmail/preview'))).toBe(true)
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/gmail/send/start'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('status')).toHaveTextContent('Gmail invitation draft created. No email was sent.')
  })

  it('keeps the connection modal open after sending through an authorized Gmail account', async () => {
    const shareUrl = `${window.location.origin}/automations/api/qbo/share/${'a'.repeat(32)}`
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => Response.json(
      String(input).includes('/gmail/preview')
        ? { from: 'accounting@headquarters.co', entityName: 'Sample Entity', subject: 'Connect QuickBooks for Sample Entity', text: '', html: '<p>Preview</p>' }
        : String(input).includes('/gmail/send/start') ? { sent: true }
          : { client_id: id, environment: 'sandbox', redirect_url: 'https://appcenter.intuit.com/connect/oauth2?state=fixture', share_url: shareUrl },
    ))
    render(<ReconnectButton clientId={id} entityName="Sample entity" environment="sandbox" mode="connect" />)
    fireEvent.click(screen.getByRole('button', { name: 'Connect QuickBooks' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Review Gmail invitation' }))
    await screen.findByRole('heading', { name: 'Review email invitation' })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: 'customer@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Invitation sent by email.')
    expect(screen.getByRole('heading', { name: 'Connect QuickBooks' })).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/gmail/send/start'))).toBe(true)
  })

  it('starts a fresh invitation draft when a new connection link is created', async () => {
    let linksCreated = 0
    const previewRequests: Array<{ shareToken: string; entityName: string; subject: string }> = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input).includes('/gmail/preview')) {
        const body = JSON.parse(String(init?.body))
        previewRequests.push(body)
        return Response.json({ from: 'accounting@headquarters.co', ...body, text: '', html: '<p>Preview</p>' })
      }
      linksCreated += 1
      return Response.json({ client_id: id, environment: 'sandbox', redirect_url: 'https://appcenter.intuit.com/connect/oauth2?state=fixture', share_url: `${window.location.origin}/automations/api/qbo/share/${String.fromCharCode(96 + linksCreated).repeat(32)}` })
    })
    render(<ReconnectButton clientId={id} entityName="Sample entity" environment="sandbox" mode="connect" />)
    fireEvent.click(screen.getByRole('button', { name: 'Connect QuickBooks' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Review Gmail invitation' }))
    await screen.findByRole('heading', { name: 'Review email invitation' })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: 'first@example.com' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Subject' }), { target: { value: 'Custom subject' } })
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    fireEvent.click(screen.getByRole('button', { name: 'Connect QuickBooks' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Review Gmail invitation' }))
    await screen.findByRole('heading', { name: 'Review email invitation' })
    expect(screen.getByLabelText('To')).toHaveValue('')
    expect(screen.getByRole('textbox', { name: 'Subject' })).toHaveValue('Connect QuickBooks for Sample Entity')
    expect(previewRequests.at(-1)).toEqual({ shareToken: 'b'.repeat(32), entityName: 'Sample Entity', subject: 'Connect QuickBooks for Sample Entity' })
  })

  it('uses only the entity name for invitations when the client display name is missing', async () => {
    const shareUrl = `${window.location.origin}/automations/api/qbo/share/${'a'.repeat(32)}`
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => new Response(JSON.stringify(
      String(input).includes('/gmail/preview')
        ? { from: 'accounting@headquarters.co', entityName: 'Demo · Procurement Hub', subject: 'Connect QuickBooks for Demo · Procurement Hub', text: '', html: '<p>Preview</p>' }
        : { client_id: id, environment: 'sandbox', redirect_url: 'https://appcenter.intuit.com/connect/oauth2?state=fixture', share_url: shareUrl },
    ), { status: 200 }))
    render(<ReconnectButton clientId={id} clientGroup="demo_operations" entityName="Demo · Procurement Hub" environment="sandbox" mode="connect" />)
    fireEvent.click(screen.getByRole('button', { name: 'Connect QuickBooks' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Review Gmail invitation' }))
    await screen.findByRole('heading', { name: 'Review email invitation' })
    const preview = fetchMock.mock.calls.find(([input]) => String(input).includes('/gmail/preview'))
    expect(JSON.parse(String(preview?.[1]?.body)).entityName).toBe('Demo · Procurement Hub')
  })

  it('keeps authorization primary and reloads saved status from the detail endpoint', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000)
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => new Response(JSON.stringify(
      String(input).includes('/reconnect?')
        ? { client_id: id, environment: 'sandbox', redirect_url: 'https://example.com/authorize' }
        : detail,
    ), { status: 200 }))
    render(
      <MemoryRouter initialEntries={[`/qbo/clients/${id}`]}>
        <Routes><Route path="/qbo/clients/:clientId" element={<ClientDetailPage />} /></Routes>
      </MemoryRouter>,
    )
    const reload = await screen.findByRole('button', { name: 'Reload saved status' })
    expect(screen.getByRole('heading', { level: 1, name: detail.name })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Entity detail' })).not.toBeInTheDocument()
    expect(screen.getByText('Client').parentElement).toHaveTextContent('Sample Group')
    expect(screen.getByRole('heading', { name: 'QuickBooks connection' }).parentElement).toHaveTextContent('QuickBooks connection')
    expect(screen.getByText('Entity ID').parentElement).toHaveTextContent(id)
    fireEvent.click(screen.getByText('Technical details', { selector: 'span' }))
    expect(screen.getByText('Realm ID').parentElement).toHaveTextContent('9341455571857172')
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect QuickBooks' }))
    expect(await screen.findByRole('link', { name: 'Open QuickBooks' })).toHaveAttribute('href', 'https://example.com/authorize')
    fireEvent.click(screen.getByRole('link', { name: 'Open QuickBooks' }))
    expect(screen.queryByRole('button', { name: 'Refresh status' })).not.toBeInTheDocument()
    now.mockReturnValue(3000)
    fireEvent.focus(window)
    expect(await screen.findByText('Saved status reloaded.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Reconnect QuickBooks' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open QuickBooks' })).toHaveAttribute('href', 'https://example.com/authorize')
    expect(fetchMock.mock.calls.filter(([input]) => String(input).endsWith(`/clients/${id}`))).toHaveLength(2)
    expect(reload).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('heading', { name: 'Reconnect QuickBooks' })).not.toBeInTheDocument()
  })

  it('opens an unavailable deep link with the connection filter applied', async () => {
    const missing = { ...summary, id: '00000000-0000-4000-8000-000000000099', name: 'Needs Verification', client_group: null }
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => new Response(JSON.stringify(
      String(input).includes('/clients?connection_status=1') ? [{ ...summary, connection_state: 'connected' }, { ...missing, connection_state: 'unavailable' }]
        : String(input).endsWith(`/${missing.id}`) ? { ...missing, connections: [] } : detail,
    ), { status: 200 }))
    render(<MemoryRouter initialEntries={['/qbo/clients?connection=unavailable']}><ClientListPage /></MemoryRouter>)
    await screen.findByRole('link', { name: 'Needs Verification' })
    expect(screen.getByRole('button', { name: /More filters/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'QuickBooks connection Unavailable' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Sample Client A' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByRole('button', { name: 'QuickBooks connection All connection states' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sample Client A' })).toBeInTheDocument()
  })

  it('opens overview deep links with the requested client grouping and connection filter', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json([
      { ...summary, connection_state: 'connected' },
      { ...unchecked, connection_state: 'reconnect-needed' },
    ]))
    const renderList = (entry: string) => render(<MemoryRouter initialEntries={[entry]}><ClientListPage /></MemoryRouter>)
    const clientsView = renderList('/qbo/clients?view=clients')
    expect(await screen.findByRole('button', { name: 'Sample Group, 1 entity' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: 'Another Group, 1 entity' })).toHaveAttribute('aria-expanded', 'false')
    clientsView.unmount()

    const entitiesView = renderList('/qbo/clients?view=entities')
    expect(await screen.findByRole('button', { name: 'Sample Group, 1 entity' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Another Group, 1 entity' })).toHaveAttribute('aria-expanded', 'true')
    entitiesView.unmount()

    renderList('/qbo/clients?view=entities&connection=reconnect-needed')
    expect(await screen.findByRole('button', { name: 'Another Group, 1 entity' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'QuickBooks connection Reconnect needed' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sample Group, 1 entity' })).not.toBeInTheDocument()
  })

  it('offers the first QuickBooks connection from the saved sandbox tier without a credential', async () => {
    const fresh = { ...summary, environments: [], connections: [] }
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => new Response(JSON.stringify(
      String(input).includes('/reconnect?')
        ? { client_id: id, environment: 'sandbox', redirect_url: 'https://example.com/authorize' }
        : fresh,
    ), { status: 200 }))
    render(<MemoryRouter initialEntries={[`/qbo/clients/${id}`]}><Routes><Route path="/qbo/clients/:clientId" element={<ClientDetailPage />} /></Routes></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { name: 'Connect QuickBooks' }))
    expect(await screen.findByRole('link', { name: 'Open QuickBooks' })).toHaveAttribute('href', 'https://example.com/authorize')
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes(`/clients/${id}/reconnect?environment=sandbox`))).toBe(true)
  })

  it('keeps the entity page and offers retry when preparing authorization fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => String(input).includes('/reconnect?')
      ? new Response(JSON.stringify({ message: 'Gateway unavailable' }), { status: 503 })
      : new Response(JSON.stringify({ ...summary, connections: [] }), { status: 200 }))
    render(<MemoryRouter initialEntries={[`/qbo/clients/${id}`]}><Routes><Route path="/qbo/clients/:clientId" element={<ClientDetailPage />} /></Routes></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { name: 'Connect QuickBooks' }))
    expect(await screen.findByText('Gateway unavailable')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Open QuickBooks' })).not.toBeInTheDocument()
  })

  it('offers the link without opening a tab automatically', async () => {
    const open = vi.spyOn(window, 'open')
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => new Response(JSON.stringify(
      String(input).includes('/reconnect?')
        ? { client_id: id, environment: 'sandbox', redirect_url: 'https://example.com/authorize' }
        : { ...summary, connections: [] },
    ), { status: 200 }))
    render(<MemoryRouter initialEntries={[`/qbo/clients/${id}`]}><Routes><Route path="/qbo/clients/:clientId" element={<ClientDetailPage />} /></Routes></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { name: 'Connect QuickBooks' }))
    expect(await screen.findByRole('link', { name: 'Open QuickBooks' })).toHaveAttribute('href', 'https://example.com/authorize')
    expect(open).not.toHaveBeenCalled()
  })

  it('sorts client groups and their entities by name or creation date', async () => {
    const older = { ...summary, id: '00000000-0000-4000-8000-000000000020', name: 'Zulu entity', client_group: 'alpha_group', created_at: '2026-01-01T12:00:00Z' }
    const newer = { ...summary, id: '00000000-0000-4000-8000-000000000021', name: 'Alpha entity', client_group: 'alpha_group', created_at: '2026-03-01T12:00:00Z' }
    const middle = { ...summary, id: '00000000-0000-4000-8000-000000000022', name: 'Middle Entity', client_group: 'zulu_group', created_at: '2026-02-01T12:00:00Z' }
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => new Response(JSON.stringify(
      String(input).includes('/clients?connection_status=1') ? [older, newer, middle].map((entity) => ({ ...entity, connection_state: 'unavailable' })) : { ...detail, connections: [] },
    ), { status: 200 }))
    render(<MemoryRouter><ClientListPage /></MemoryRouter>)
    await screen.findByRole('link', { name: 'Middle Entity' })
    const names = () => within(screen.getByRole('list', { name: 'Entities by client' })).getAllByRole('button').filter((button) => button.getAttribute('aria-controls')?.startsWith('client-group-')).map((button) => button.getAttribute('aria-label'))
    expect(names()).toEqual(['Alpha Group, 2 entities', 'Zulu Group, 1 entity'])
    chooseFilter('Sort by', 'Client name Z–A')
    expect(names()).toEqual(['Zulu Group, 1 entity', 'Alpha Group, 2 entities'])
    chooseFilter('Sort by', 'Newest created')
    expect(names()).toEqual(['Alpha Group, 2 entities', 'Zulu Group, 1 entity'])
    const alphaGroup = screen.getByRole('list', { name: 'Alpha Group entities' })
    expect(within(alphaGroup).getAllByRole('link').map((link) => link.getAttribute('aria-label'))).toEqual(['Alpha Entity', 'Zulu Entity'])
    chooseFilter('Sort by', 'Oldest created')
    expect(names()).toEqual(['Alpha Group, 2 entities', 'Zulu Group, 1 entity'])
    expect(within(alphaGroup).getAllByRole('link').map((link) => link.getAttribute('aria-label'))).toEqual(['Zulu Entity', 'Alpha Entity'])
  })

  it('starts long hierarchies collapsed and searches entity and client names', async () => {
    const entities = Array.from({ length: 17 }, (_, index) => ({
      ...summary,
      id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      name: index === 9 ? 'Payroll East' : `Entity ${index + 1}`,
      client_group: `client_${String(index + 1).padStart(2, '0')}`,
      connection_state: 'unavailable',
    }))
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(entities), { status: 200 }))
    render(<MemoryRouter><ClientListPage /></MemoryRouter>)
    expect(await screen.findByText('17 entities')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Client 01, 1 entity' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('link', { name: 'Payroll East' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'Payroll' } })
    expect(screen.getByRole('button', { name: 'Client 10, 1 entity' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('link', { name: 'Payroll East' })).toBeInTheDocument()
    expect(screen.getAllByText('1 entity').length).toBeGreaterThan(0)
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'Client 05' } })
    expect(screen.getByRole('link', { name: 'Entity 5' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('groups entities under expandable clients and searches client names and unassigned records', async () => {
    const another = { ...summary, id: '00000000-0000-4000-8000-000000000010', name: 'Sample Client B' }
    const legacy = { ...summary, id: '00000000-0000-4000-8000-000000000011', name: 'Legacy Entity', client_group: null }
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => new Response(JSON.stringify(
      String(input).includes('/clients?connection_status=1') ? [summary, another, legacy].map((entity) => ({ ...entity, connection_state: 'connected' })) : { ...detail, id: String(input).split('/').at(-1) },
    ), { status: 200 }))
    render(<MemoryRouter><ClientListPage /></MemoryRouter>)
    expect(await screen.findByRole('link', { name: 'Legacy Entity' })).toBeInTheDocument()
    const groups = screen.getByRole('list', { name: 'Entities by client' })
    expect(within(groups).getAllByRole('listitem')).toHaveLength(5)
    expect(screen.getByRole('button', { name: 'Sample Group, 2 entities' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'No client assigned, 1 entity' })).toBeInTheDocument()
    const firstEntity = screen.getByRole('link', { name: 'Sample Client A' })
    expect(firstEntity).not.toHaveTextContent('Sample Group')
    expect(screen.getByRole('link', { name: 'Legacy Entity' })).not.toHaveTextContent('No client assigned')
    fireEvent.click(screen.getByRole('button', { name: 'Sample Group, 2 entities' }))
    expect(screen.getByRole('button', { name: 'Sample Group, 2 entities' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('link', { name: 'Sample Client A' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sample Group, 2 entities' }))
    expect(screen.getByRole('link', { name: 'Sample Client A' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sample Group, 2 entities' }))
    expect(screen.queryByRole('button', { name: /^Client All clients$/ })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'Sample Group' } })
    expect(screen.getByRole('button', { name: 'Sample Group, 2 entities' })).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Sample Group, 2 entities' }))
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sample Client A' })).toHaveAttribute('href', `/qbo/clients/${id}`)
    expect(screen.getByRole('link', { name: 'Sample Client B' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Legacy Entity' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'No client assigned, 1 entity' })).not.toBeInTheDocument()
    expect(screen.getAllByText('2 entities').length).toBeGreaterThan(0)
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'No client assigned' } })
    expect(screen.getByRole('link', { name: 'Legacy Entity' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Sample Client A' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'No client assigned, 1 entity' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByRole('link', { name: 'Sample Client A' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
  }, 10000)

  it('filters by insertion date, including an inclusive custom day', async () => {
    const recent = { ...summary, created_at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(), connection_state: 'connected' }
    const older = { ...summary, id: '00000000-0000-4000-8000-000000000030', name: 'Older Entity', created_at: '2025-01-15T12:00:00Z', connection_state: 'unavailable' }
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify([recent, older]), { status: 200 }))
    render(<MemoryRouter><ClientListPage /></MemoryRouter>)
    await screen.findByRole('link', { name: 'Older Entity' })
    chooseFilter('Created', 'Last 7 days')
    expect(screen.getByRole('link', { name: 'Sample Client A' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Older Entity' })).not.toBeInTheDocument()
    chooseFilter('Created', 'Custom range')
    expect(screen.queryByRole('link', { name: 'Older Entity' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Created Last 7 days' })).toBeInTheDocument()
    expect(screen.queryByLabelText('From')).not.toBeInTheDocument()
    chooseFilter('Created', 'Custom range')
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2025-01-15' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2025-01-15' } })
    expect(screen.queryByRole('link', { name: 'Older Entity' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Apply range' }))
    expect(screen.getByRole('link', { name: 'Older Entity' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Sample Client A' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('From')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Created Jan 15, 2025/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByRole('link', { name: 'Sample Client A' })).toBeInTheDocument()
  })

  it('shows the saved state without environment or review time in the list', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const path = String(input)
      return new Response(JSON.stringify(path.includes('/clients?connection_status=1') ? [{ ...summary, connection_state: 'connected' }] : detail), { status: 200 })
    })
    render(<MemoryRouter><ClientListPage /></MemoryRouter>)
    const cards = await screen.findByRole('list', { name: 'Entities by client' })
    expect((await within(cards).findAllByText('Connected')).length).toBeGreaterThan(0)
    expect(screen.queryByText('sandbox: Connected')).not.toBeInTheDocument()
    expect(screen.queryByText(/21\/10\/2026/)).not.toBeInTheDocument()
    expect(screen.queryByText('No review recorded')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reconnect QuickBooks' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sample Client A' })).toHaveAttribute('href', `/qbo/clients/${id}`)
    fireEvent.click(screen.getByRole('button', { name: /More filters/ }))
    expect(screen.getByRole('button', { name: 'QuickBooks connection All connection states' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sample Group, 1 entity' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Actions' })).not.toBeInTheDocument()
    expect(screen.queryByText('Status:')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    const infoButton = screen.getByRole('button', { name: 'About this entity list' })
    fireEvent.focus(infoButton)
    expect(screen.getByRole('tooltip')).toHaveTextContent('Only entities you can access appear here. Search or filter by creation date and QuickBooks connection.')
    fireEvent.blur(infoButton)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('returns from entity detail with list filters, search, and expanded client intact', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => new Response(JSON.stringify(
      String(input).includes('/clients?connection_status=1') ? [{ ...summary, connection_state: 'connected' }] : detail,
    ), { status: 200 }))
    render(<MemoryRouter initialEntries={['/qbo/clients?view=clients&connection=connected']}><Routes>
      <Route path="/qbo/clients" element={<ClientListPage />} />
      <Route path="/qbo/clients/:clientId" element={<ClientDetailPage />} />
    </Routes></MemoryRouter>)
    await screen.findByRole('button', { name: 'Sample Group, 1 entity' })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'Sample' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sample Group, 1 entity' }))
    fireEvent.click(screen.getByRole('link', { name: 'Sample Client A' }))
    const breadcrumb = await screen.findByRole('navigation', { name: 'Entity breadcrumb' })
    expect(within(breadcrumb).getByRole('link', { name: 'Clients & Integrations' })).toHaveAttribute('href', '/qbo/clients?view=clients&connection=connected')
    expect(screen.queryByRole('link', { name: 'Back to list' })).not.toBeInTheDocument()
    fireEvent.click(within(breadcrumb).getByRole('link', { name: 'Clients & Integrations' }))
    expect(await screen.findByRole('searchbox', { name: 'Search' })).toHaveValue('Sample')
    expect(screen.getByRole('button', { name: 'Sample Group, 1 entity' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('link', { name: 'Sample Client A' })).toBeInTheDocument()
  })

  it('shows Reconnect needed for an inactive client while preserving its record status', async () => {
    const inactive = { ...summary, id: '00000000-0000-4000-8000-000000000005', name: 'Sample Client F', status: 'inactive' }
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => new Response(JSON.stringify(
      String(input).includes('/clients?connection_status=1')
        ? [{ ...summary, connection_state: 'connected' }, { ...inactive, connection_state: 'reconnect-needed' }]
        : { ...detail, id: inactive.id, connections: detail.connections },
    ), { status: 200 }))
    render(<MemoryRouter><ClientListPage /></MemoryRouter>)
    expect(await screen.findByText('Inactive entity')).toBeInTheDocument()
    expect(screen.queryByText('Status: Active')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('Reconnect needed')).toBeInTheDocument())
    expect(screen.getByText('Connected')).toBeInTheDocument()
    expect(screen.queryByText('Unavailable')).not.toBeInTheDocument()
    chooseFilter('QuickBooks connection', 'Reconnect needed')
    expect(screen.getByText('Inactive entity')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sample Client F' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Sample Client A' })).not.toBeInTheDocument()
  })

  it('places the saved review in client detail and keeps reconnect secondary', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => new Response(JSON.stringify(
      String(input).includes('/reconnect?')
        ? { client_id: id, environment: 'sandbox', redirect_url: 'https://example.com/authorize' }
        : detail,
    ), { status: 200 }))
    render(
      <MemoryRouter initialEntries={[`/qbo/clients/${id}`]}>
        <Routes><Route path="/qbo/clients/:clientId" element={<ClientDetailPage />} /></Routes>
      </MemoryRouter>,
    )
    expect((await screen.findAllByText('Connected')).length).toBeGreaterThan(0)
    expect(screen.getByText(/Last checked:/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reconnect QuickBooks' })).toBeInTheDocument()
    expect(screen.queryByText('Reconnect QuickBooks', { selector: 'summary' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Sample Client A' })).toBeInTheDocument()
    expect(screen.getByText('Active entity')).toBeInTheDocument()
    expect(screen.getByText('Client').parentElement).toHaveTextContent('Sample Group')
    const connectionInfo = screen.getByRole('button', { name: 'About QuickBooks connection' })
    fireEvent.focus(connectionInfo)
    expect(screen.getByRole('tooltip')).toHaveTextContent('QuickBooks connection status and authorization options for this entity.')
    fireEvent.blur(connectionInfo)
    expect(screen.queryByText(/credential review/)).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Client details' })).not.toBeInTheDocument()
    expect(screen.getAllByText('Sandbox').length).toBeGreaterThan(0)
    expect(screen.getByText('Entity ID').parentElement).toHaveTextContent(id)
    expect(screen.getAllByText('Sandbox').length).toBeGreaterThan(0)
    const technicalDetails = screen.getByText('Technical details').closest('details')
    expect(technicalDetails).not.toHaveAttribute('open')
    expect(within(technicalDetails as HTMLElement).getByText('Realm ID').parentElement).toHaveTextContent('9341455571857172')
    expect(screen.getByText('Created')).toBeInTheDocument()
    expect(screen.getByText(new Date(detail.created_at).toLocaleString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
    }))).toBeInTheDocument()
    expect(screen.getByText(id)).toBeInTheDocument()
    expect(screen.queryByText('Collapsed')).not.toBeInTheDocument()
    expect(screen.queryByText('Show technical payload')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete entity' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reconnect QuickBooks' })).toBeInTheDocument()
    expect(screen.queryByText('Continue reconnect')).not.toBeInTheDocument()
    expect(screen.queryByText('Reconnect QuickBooks from Sample Client A')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect QuickBooks' }))
    expect(await screen.findByRole('link', { name: 'Open QuickBooks' })).toHaveAttribute('href', 'https://example.com/authorize')
  })

  it('deactivates and reactivates one entity without deleting it or using metadata status', async () => {
    let saved = { ...detail, metadata: { tier: 'sandbox', status: 'active' } }
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      if (init?.method === 'PATCH') {
        saved = { ...saved, status: JSON.parse(String(init.body)).status }
        return new Response(JSON.stringify(saved), { status: 200 })
      }
      return new Response(JSON.stringify(saved), { status: 200 })
    })
    render(
      <MemoryRouter initialEntries={[`/qbo/clients/${id}`]}>
        <Routes><Route path="/qbo/clients/:clientId" element={<ClientDetailPage />} /></Routes>
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Deactivate entity' }))
    expect(screen.getByRole('dialog', { name: 'Deactivate entity?' })).toHaveTextContent('both prod and sandbox')
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false)
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Deactivate entity?' })).getByRole('button', { name: 'Deactivate entity' }))
    await waitFor(() => expect(screen.getByText('Inactive entity')).toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Activate entity' })).toHaveFocus())
    expect(screen.getByText(/Connection details below are the last saved values/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reconnect QuickBooks' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete entity' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Activate entity' }))
    await waitFor(() => expect(screen.getByText('Active entity')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Reconnect QuickBooks' })).toBeInTheDocument()
    const patches = fetchMock.mock.calls.filter(([, init]) => init?.method === 'PATCH')
    expect(patches).toHaveLength(2)
    expect(patches.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([{ status: 'inactive' }, { status: 'active' }])
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
  })

  it('keeps an entity active when deactivation fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => init?.method === 'PATCH'
      ? new Response(JSON.stringify({ message: 'Gateway unavailable' }), { status: 502 })
      : new Response(JSON.stringify(detail), { status: 200 }))
    render(
      <MemoryRouter initialEntries={[`/qbo/clients/${id}`]}>
        <Routes><Route path="/qbo/clients/:clientId" element={<ClientDetailPage />} /></Routes>
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Deactivate entity' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Deactivate entity?' })).getByRole('button', { name: 'Deactivate entity' }))
    expect(await screen.findByText('Gateway unavailable')).toBeInTheDocument()
    expect(screen.getByText('Active entity')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete entity' })).toBeInTheDocument()
  })

  it('shows an unchecked credential as unknown in the detail', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      ...detail,
      connections: [{ ...detail.connections[0], is_connected: false, connection_checked_at: null }],
    }), { status: 200 }))
    render(
      <MemoryRouter initialEntries={[`/qbo/clients/${id}`]}>
        <Routes><Route path="/qbo/clients/:clientId" element={<ClientDetailPage />} /></Routes>
      </MemoryRouter>,
    )
    expect((await screen.findAllByText('Unavailable')).length).toBeGreaterThan(0)
    expect(screen.getByText(/No review recorded/)).toBeInTheDocument()
  })

  it('shows three connection labels without calling missing data a reconnection', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const path = String(input)
      if (path.includes('/clients?connection_status=1')) {
        return new Response(JSON.stringify([
          { ...disconnected, connection_state: 'reconnect-needed' },
          { ...unchecked, connection_state: 'unavailable' },
          { ...unavailable, connection_state: 'unavailable' },
        ]), { status: 200 })
      }
      if (path.endsWith(`/${unavailable.id}`)) {
        return new Response(JSON.stringify({ message: 'Gateway unavailable' }), { status: 502 })
      }
      const client = path.endsWith(`/${disconnected.id}`) ? disconnected : unchecked
      return new Response(JSON.stringify({
        ...client,
        connections: [{
          environment: 'sandbox',
          is_connected: false,
          connection_checked_at: client === disconnected ? '2026-10-21T22:49:48.091203Z' : null,
          realm_id: null,
        }],
      }), { status: 200 })
    })
    render(<MemoryRouter><ClientListPage /></MemoryRouter>)
    await screen.findByRole('list', { name: 'Entities by client' })
    expect(await screen.findByText('Reconnect needed')).toBeInTheDocument()
    expect(screen.getAllByText('Unavailable')).toHaveLength(2)
    expect(screen.getAllByText('Unavailable')).toHaveLength(2)
    expect(screen.getAllByText('Reconnect needed')).toHaveLength(1)
  })

  it('combines client search and connection filters without treating an error as disconnected', async () => {
    const unassignedNoCredential = { ...noCredential, client_group: null }
    const entities = [summary, disconnected, unchecked, unavailable, unassignedNoCredential]
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const path = String(input)
      if (path.includes('/clients?connection_status=1')) return new Response(JSON.stringify(entities.map((entity) => ({
        ...entity,
        connection_state: entity.id === unavailable.id ? 'unavailable'
          : entity.id === unassignedNoCredential.id || entity.id === unchecked.id ? 'unavailable'
            : entity.id === disconnected.id ? 'reconnect-needed' : 'connected',
      }))), { status: 200 })
      if (path.endsWith(`/${unavailable.id}`)) return new Response(JSON.stringify({ message: 'Gateway unavailable' }), { status: 502 })
      const entity = entities.find((row) => path.endsWith(`/${row.id}`))!
      if (entity.id === unassignedNoCredential.id) return new Response(JSON.stringify({ ...entity, connections: [] }), { status: 200 })
      return new Response(JSON.stringify({
        ...entity,
        connections: [{ environment: 'sandbox', realm_id: null,
          is_connected: entity.id !== disconnected.id,
          connection_checked_at: entity.id === unchecked.id ? null : '2026-10-21T22:49:48Z',
        }],
      }), { status: 200 })
    })
    render(<MemoryRouter><ClientListPage /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { name: /More filters/ }))
    const connectionSelect = await screen.findByRole('button', { name: 'QuickBooks connection All connection states' })
    await waitFor(() => expect(connectionSelect).not.toBeDisabled())
    fireEvent.click(connectionSelect)
    expect(within(screen.getByRole('listbox', { name: 'QuickBooks connection' })).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Connected', 'Reconnect needed', 'Unavailable',
    ])
    expect(screen.queryByRole('option', { name: 'All connection states' })).not.toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('option', { name: 'Connected' }), { key: 'Escape' })

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'Sample Group' } })
    chooseFilter('QuickBooks connection', 'Reconnect needed')
    expect(screen.getByRole('link', { name: 'Sample Client B' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Sample Client A' })).not.toBeInTheDocument()
    expect(screen.getAllByText('1 entity').length).toBeGreaterThan(0)

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'No client assigned' } })
    expect(screen.getByText('No entities match these filters.')).toBeInTheDocument()
    chooseFilter('QuickBooks connection', 'Unavailable')
    expect(screen.getByRole('link', { name: 'Sample Client D' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sample Client E' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(8)
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
  })

  it('starts with select range and offers only the global clear action', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => new Response(JSON.stringify(
      String(input).includes('/clients?connection_status=1') ? [summary, unchecked].map((entity) => ({ ...entity, connection_state: 'connected' })) : { ...detail, id: String(input).split('/').at(-1) },
    ), { status: 200 }))
    render(<MemoryRouter><ClientListPage /></MemoryRouter>)
    await screen.findByRole('list', { name: 'Entities by client' })
    fireEvent.click(screen.getByRole('button', { name: /More filters/ }))
    expect(await screen.findByRole('button', { name: 'Created Select range' })).toBeInTheDocument()
    expect(screen.queryByLabelText('From')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Created Select range' }))
    expect(within(screen.getByRole('listbox', { name: 'Created' })).getAllByRole('option').at(-1)).toHaveTextContent('Custom range')
    fireEvent.keyDown(screen.getByRole('listbox', { name: 'Created' }), { key: 'Escape' })
    chooseFilter('Created', 'Last 7 days')
    expect(screen.queryByRole('button', { name: 'Clear Created filter' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Clear/i })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByRole('button', { name: 'Created Select range' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
  })

  it('ignores an incomplete custom range in a saved URL', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify([summary]), { status: 200 }))
    render(<MemoryRouter initialEntries={['/automations/qbo/clients?created=custom']}><ClientListPage /></MemoryRouter>)
    await screen.findByRole('list', { name: 'Entities by client' })
    fireEvent.click(screen.getByRole('button', { name: /More filters/ }))
    expect(screen.getByRole('button', { name: 'Created Select range' })).toBeInTheDocument()
    expect(screen.queryByLabelText('From')).not.toBeInTheDocument()
  })

  it('summarizes an applied custom range without persistent date fields', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify([summary]), { status: 200 }))
    render(<MemoryRouter initialEntries={['/automations/qbo/clients?created=custom&from=2025-10-01&to=2025-10-29']}><ClientListPage /></MemoryRouter>)
    await screen.findByText('No entities match these filters.')
    expect(screen.getByRole('button', { name: 'Created Oct 1–29, 2025' })).toBeInTheDocument()
    expect(screen.queryByLabelText('From')).not.toBeInTheDocument()
  })

  it('does not allow future dates in a custom creation range', async () => {
    const today = new Date()
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
    const dateText = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify([summary]), { status: 200 }))
    render(<MemoryRouter><ClientListPage /></MemoryRouter>)
    await screen.findByRole('list', { name: 'Entities by client' })
    chooseFilter('Created', 'Custom range')
    expect(screen.getByLabelText('From')).toHaveAttribute('max', dateText(today))
    expect(screen.getByLabelText('To')).toHaveAttribute('max', dateText(today))
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2025-01-01' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: dateText(tomorrow) } })
    expect(screen.getByText('Dates cannot be in the future.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Apply range' })).toBeDisabled()
  })

  it('caps a future custom URL date at today', async () => {
    const today = new Date()
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
    const dateText = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    function Query() { return <output data-testid="current-query">{useLocation().search}</output> }
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify([summary]), { status: 200 }))
    render(<MemoryRouter initialEntries={[`/automations/qbo/clients?created=custom&from=2025-01-01&to=${dateText(tomorrow)}`]}><ClientListPage /><Query /></MemoryRouter>)
    await waitFor(() => expect(screen.getByTestId('current-query')).toHaveTextContent(`to=${dateText(today)}`))
    expect(screen.getByRole('button', { name: /Created Jan 1, 2025/ })).toHaveTextContent(new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(today))
  })

  it('does not show disconnected when loading the whole client list fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ message: 'Gateway unavailable' }), { status: 502 }))
    render(<MemoryRouter><ClientListPage /></MemoryRouter>)
    expect(await screen.findByText('Unable to load entities')).toBeInTheDocument()
    expect(screen.queryByText(/Disconnected/)).not.toBeInTheDocument()
    expect(screen.queryByText('No entities found')).not.toBeInTheDocument()
  })

  it('shows no credential instead of not checked for tier-only metadata in the list', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => new Response(JSON.stringify(
      String(input).includes('/clients?connection_status=1') ? [{ ...noCredential, connection_state: 'unavailable' }] : { ...noCredential, connections: [] },
    ), { status: 200 }))
    render(<MemoryRouter><ClientListPage /></MemoryRouter>)
    const cards = await screen.findByRole('list', { name: 'Entities by client' })
    expect((await within(cards).findAllByText('Unavailable')).length).toBeGreaterThan(0)
    expect(within(cards).queryByText(/Not checked/)).not.toBeInTheDocument()
  })

  it('shows no credential instead of not checked for tier-only metadata in the detail', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      ...noCredential,
      connections: [],
    }), { status: 200 }))
    render(
      <MemoryRouter initialEntries={[`/qbo/clients/${noCredential.id}`]}>
        <Routes><Route path="/qbo/clients/:clientId" element={<ClientDetailPage />} /></Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText('Not connected')).toBeInTheDocument()
    expect(screen.queryByText('Not connected yet')).not.toBeInTheDocument()
    expect(screen.queryByText(/Not checked/)).not.toBeInTheDocument()
  })

  it('does not call a failed detail lookup a missing client or disconnected', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      message: 'Gateway unavailable',
    }), { status: 502 }))
    render(
      <MemoryRouter initialEntries={[`/qbo/clients/${unavailable.id}`]}>
        <Routes><Route path="/qbo/clients/:clientId" element={<ClientDetailPage />} /></Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText('Gateway unavailable')).toBeInTheDocument()
    expect(screen.queryByText('Entity not found.')).not.toBeInTheDocument()
    expect(screen.queryByText(/Disconnected/)).not.toBeInTheDocument()
  })
})
