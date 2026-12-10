import { useEffect, useRef, useState } from 'react'
import { Link2, Link2Off } from 'lucide-react'
import { Button } from '../../components/Button'
import { apiRequest } from '../../api/finopsApi'
import slackIcon from '../../assets/slack.svg'

type SlackIdentity = { name: string; email: string }
type SlackStatus = { configured: boolean; connected: boolean; user: SlackIdentity | null }
type SlackPending = { shareToken: string | null }

export function SlackConnection() {
  const [status, setStatus] = useState<SlackStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const callbackRef = useRef<{ linked: boolean; legacyReady: boolean; failure: string | null } | null>(null)
  const legacyLinkRef = useRef<Promise<void> | null>(null)
  if (!callbackRef.current) {
    const params = new URLSearchParams(window.location.search)
    callbackRef.current = { linked: params.get('slack_linked') === 'profile',
      legacyReady: params.get('slack_link_ready') === 'profile', failure: params.get('slack_error') }
  }

  useEffect(() => {
    let active = true
    const { linked, legacyReady, failure } = callbackRef.current!
    if (linked || legacyReady || failure) {
      const params = new URLSearchParams(window.location.search)
      params.delete('slack_linked')
      params.delete('slack_link_ready')
      params.delete('slack_error')
      window.history.replaceState(null, '', `${window.location.pathname}${params.size ? `?${params}` : ''}`)
    }
    if (!legacyLinkRef.current) legacyLinkRef.current = (async () => {
      const pending = await apiRequest<SlackPending>('/auth/slack/pending').catch(() => null)
      if (pending?.shareToken === null) await apiRequest('/auth/slack/confirm', { method: 'POST', body: '{}' })
    })()
    void (async () => {
      try {
        await legacyLinkRef.current
        const current = await apiRequest<SlackStatus>('/auth/slack/status')
        if (active) setStatus(current)
      } catch { if (active) setError('Could not complete your Slack connection. Try again.') }
    })()
    if (failure) setError(failure === 'account_conflict'
      ? 'Disconnect the current Slack account before connecting another.'
      : 'Slack authorization did not complete. Try again.')
    return () => { active = false }
  }, [])

  const start = async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await apiRequest<{ authorization_url: string }>('/auth/slack/start', { method: 'POST', body: '{}' })
      const url = new URL(result.authorization_url)
      if (url.protocol !== 'https:' || url.hostname !== 'slack.com') throw new Error('Invalid Slack authorization URL')
      window.location.assign(url.href)
    } catch { setError('Could not start Slack authorization.') }
    finally { setBusy(false) }
  }

  const disconnect = async () => {
    setBusy(true)
    setError(null)
    try {
      await apiRequest('/auth/slack/link', { method: 'DELETE' })
      setStatus(await apiRequest<SlackStatus>('/auth/slack/status'))
    } catch { setError('Could not disconnect Slack. Try again.') }
    finally { setBusy(false) }
  }

  return <section aria-labelledby="slack-connection-title" className="mt-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
    <h2 id="slack-connection-title" className="flex items-center gap-2 text-base font-semibold text-slate-950"><img src={slackIcon} alt="" className="h-5 w-5 shrink-0" />Slack account</h2>
    {status?.connected && status.user ? <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
      <p>Connected as <strong>{status.user.name}</strong> ({status.user.email}). Messages you approve in FinOps are sent as this Slack user.</p>
      <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => void disconnect()} className="icon-first-action" aria-label="Disconnect Slack" icon={<Link2Off aria-hidden="true" className="h-4 w-4" />}><span className="icon-first-label">Disconnect Slack</span></Button>
    </div> : <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
      <p className="text-slate-600">{status?.configured === false ? 'Slack is not configured.' : 'Link your Slack account to send reviewed invitations from FinOps.'}</p>
      {status?.configured && <Button type="button" size="sm" disabled={busy} onClick={() => void start()} className="icon-first-action" aria-label="Connect Slack" icon={<Link2 aria-hidden="true" className="h-4 w-4" />}><span className="icon-first-label">Connect Slack</span></Button>}
    </div>}
    {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
  </section>
}
