import { useEffect, useState } from 'react'
import { apiRequest } from '../../api/finopsApi'
import { useAuth } from './useAuth'

type SlackIdentity = { name: string; email: string }
type SlackStatus = { configured: boolean; connected: boolean; user: SlackIdentity | null }
type SlackPending = { user: SlackIdentity; teamId: string; shareToken: string | null }

export function SlackConnection() {
  const { user } = useAuth()
  const [status, setStatus] = useState<SlackStatus | null>(null)
  const [pending, setPending] = useState<SlackPending | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const params = new URLSearchParams(window.location.search)
    const ready = params.get('slack_link_ready') === 'profile'
    const failure = params.get('slack_error')
    if (ready || failure) {
      params.delete('slack_link_ready')
      params.delete('slack_error')
      window.history.replaceState(null, '', `${window.location.pathname}${params.size ? `?${params}` : ''}`)
    }
    void apiRequest<SlackStatus>('/auth/slack/status').then((value) => { if (active) setStatus(value) })
      .catch(() => { if (active) setError('Could not load your Slack connection.') })
    if (ready) void apiRequest<SlackPending>('/auth/slack/pending').then((value) => { if (active) setPending(value) })
      .catch(() => { if (active) setError('Slack authorization expired. Try again.') })
    if (failure) setError('Slack authorization did not complete. Try again.')
    return () => { active = false }
  }, [])

  const start = async () => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const result = await apiRequest<{ authorization_url: string }>('/auth/slack/start', { method: 'POST', body: '{}' })
      const url = new URL(result.authorization_url)
      if (url.protocol !== 'https:' || url.hostname !== 'slack.com') throw new Error('Invalid Slack authorization URL')
      window.location.assign(url.href)
    } catch { setError('Could not start Slack authorization.') }
    finally { setBusy(false) }
  }

  const confirm = async () => {
    if (!pending) return
    setBusy(true)
    setError(null)
    try {
      await apiRequest('/auth/slack/confirm', { method: 'POST', body: '{}' })
      setStatus(await apiRequest<SlackStatus>('/auth/slack/status'))
      setPending(null)
    } catch { setError('Could not link your Slack account. Try again.') }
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

  const cancel = async () => {
    setBusy(true)
    setError(null)
    try {
      await apiRequest('/auth/slack/pending', { method: 'DELETE' })
      setPending(null)
      setNotice('Slack connection canceled.')
    } catch { setError('Could not cancel Slack authorization. Try again.') }
    finally { setBusy(false) }
  }

  return <section aria-labelledby="slack-connection-title" className="mt-6 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
    <h2 id="slack-connection-title" className="text-base font-semibold text-slate-950">Slack account</h2>
    {pending ? <div className="mt-3 space-y-3 text-sm text-slate-700">
      <p>Slack authorized <strong>{pending.user.name}</strong> ({pending.user.email}). Link this account to {user?.email}? Invitations will be sent as this Slack user only after you review and send them.</p>
      <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => void cancel()} className="rounded-lg border border-slate-300 px-3 py-2 font-medium">Cancel</button><button type="button" disabled={busy} onClick={() => void confirm()} className="rounded-lg bg-hq-teal px-3 py-2 font-medium text-white disabled:opacity-50">Link Slack account</button></div>
    </div> : status?.connected && status.user ? <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
      <p>Connected as <strong>{status.user.name}</strong> ({status.user.email}). Messages you approve in FinOps are sent as this Slack user.</p>
      <button type="button" disabled={busy} onClick={() => void disconnect()} className="rounded-lg border border-slate-300 px-3 py-2 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">Disconnect Slack</button>
    </div> : <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
      <p className="text-slate-600">{status?.configured === false ? 'Slack is not configured.' : 'Link your Slack account to send reviewed invitations from FinOps.'}</p>
      {status?.configured && <button type="button" disabled={busy} onClick={() => void start()} className="rounded-lg bg-hq-teal px-3 py-2 font-medium text-white disabled:opacity-50">Connect Slack</button>}
    </div>}
    {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
    {notice && <p role="status" className="mt-3 text-sm text-slate-600">{notice}</p>}
  </section>
}
