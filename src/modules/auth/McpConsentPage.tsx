import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiRequest } from '../../api/finopsApi'
import { useAuth } from './useAuth'
import hqLogo from '../../assets/hq-logo.png'

type Consent = { client: string; scope: string; resource: string; request: string; user: { email: string; name: string } }

export function McpConsentPage() {
  const [params] = useSearchParams()
  const request = params.get('request') || ''
  const invalidRequest = !/^[A-Za-z0-9_-]{43}$/.test(request)
  const { user } = useAuth()
  const [consent, setConsent] = useState<Consent | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (invalidRequest) return
    let active = true
    apiRequest<Consent>(`/oauth/consent?request=${request}`).then((value) => {
      if (active) setConsent(value)
    }).catch(() => { if (active) setError('This authorization request expired. Return to your app and try again.') })
    return () => { active = false }
  }, [request, invalidRequest])

  const decide = async (approve: boolean) => {
    setBusy(true)
    setError(null)
    try {
      const result = await apiRequest<{ redirect_url: string }>('/oauth/consent', {
        method: 'POST', body: JSON.stringify({ request, approve }),
      })
      window.location.assign(result.redirect_url)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not complete authorization.')
      setBusy(false)
    }
  }

  return <main className="flex min-h-screen items-center justify-center bg-hq-gray px-4 py-10">
    <section className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-soft sm:p-8" aria-labelledby="mcp-consent-title">
      <img src={hqLogo} alt="Headquarters" className="h-10 w-10 rounded-full object-contain" />
      <p className="mt-6 text-xs font-semibold uppercase tracking-wider text-hq-teal">FinOps access</p>
      <h1 id="mcp-consent-title" className="mt-2 text-2xl font-semibold text-slate-900">Connect {consent?.client || 'an app'} to FinOps?</h1>
      {consent && <>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          {consent.client} will be able to use the QBO Gateway MCP as {user?.email || consent.user.email}. The operations available follow your current FinOps permissions. FinOps will ask the Gateway to check them again when the app uses a tool.
        </p>
        <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
          <p className="font-medium text-slate-900">Access requested</p>
          <p className="mt-1 text-slate-600">QBO API tools, including permitted reads, connection actions, and writes.</p>
        </div>
        <p className="mt-4 text-xs leading-5 text-slate-500">Approving the connection does not approve individual changes. The app must ask before a write, and the Gateway enforces your grants.</p>
        <div className="mt-7 flex justify-end gap-3">
          <button type="button" disabled={busy} onClick={() => void decide(false)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 disabled:opacity-50">Cancel</button>
          <button type="button" disabled={busy} onClick={() => void decide(true)} className="rounded-lg bg-hq-teal px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Connecting…' : `Connect ${consent.client}`}</button>
        </div>
      </>}
      {!consent && !error && <p className="mt-4 text-sm text-slate-600">Checking authorization request…</p>}
      {(error || invalidRequest) && <p role="alert" className="mt-4 text-sm text-red-700">{error || 'This authorization request is invalid.'}</p>}
    </section>
  </main>
}
