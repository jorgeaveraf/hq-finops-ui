import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiRequest } from '../../api/finopsApi'
import { useAuth } from './useAuth'
import hqLogo from '../../assets/hq-logo.png'
import { Check, LoaderCircle, X } from 'lucide-react'

type Consent = { client: string; client_id: string; redirect_uri: string; scope: string; resource: string; request: string; user: { email: string; name: string } }

export function McpConsentPage() {
  const [params] = useSearchParams()
  const request = params.get('request') || ''
  const invalidRequest = !/^[A-Za-z0-9_-]{43}$/.test(request)
  const { user } = useAuth()
  const [consent, setConsent] = useState<Consent | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const clientOrigin = consent?.client_id.startsWith('https://') ? new URL(consent.client_id).hostname : null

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
      <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-hq-teal">FinOps access</p>
      <h1 id="mcp-consent-title" className="mcp-consent-client-name mt-2 text-2xl font-semibold tracking-tight text-slate-900">Connect {consent?.client || 'an app'} to FinOps?</h1>
      {consent && <>
        <div className="mt-5 space-y-2 text-sm leading-6 text-slate-700">
          <p>Use QBO Gateway as <strong className="mcp-consent-user-email font-semibold text-slate-900">{user?.email || consent.user.email}</strong>.</p>
          <p>Access follows your FinOps permissions. Each write still requires approval.</p>
        </div>
        {clientOrigin && <p className="mt-3 break-all text-xs text-slate-500">Client: {clientOrigin}</p>}
        <details className="group mt-5 text-sm text-slate-600">
          <summary className="mcp-consent-details-toggle w-fit cursor-pointer rounded-md font-medium text-hq-teal focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal">Connection details</summary>
          <dl className="mt-3 space-y-2 break-all rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-5">
            <div><dt className="font-semibold text-slate-700">Client ID</dt><dd>{consent.client_id}</dd></div>
            <div><dt className="font-semibold text-slate-700">Return to</dt><dd>{new URL(consent.redirect_uri).origin}</dd></div>
          </dl>
        </details>
        <div className="mcp-consent-actions mt-7 flex flex-wrap justify-end gap-3">
          <button type="button" aria-label="Cancel connection" disabled={busy} onClick={() => void decide(false)} className="icon-first-action rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal disabled:opacity-50"><X aria-hidden="true" className="h-4 w-4" /><span className="icon-first-label">Cancel</span></button>
          <button type="button" aria-label={`Connect ${consent.client}`} disabled={busy} onClick={() => void decide(true)} className="icon-first-action rounded-lg bg-hq-teal px-3 text-sm font-semibold text-white hover:bg-hq-tealDark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal disabled:opacity-50">{busy ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" /> : <Check aria-hidden="true" className="h-4 w-4" />}<span className="icon-first-label">{busy ? 'Connecting…' : `Connect ${consent.client}`}</span></button>
        </div>
      </>}
      {!consent && !error && !invalidRequest && <p className="mt-4 text-sm text-slate-600">Checking authorization request…</p>}
      {(error || invalidRequest) && <p role="alert" className="mt-4 text-sm text-red-700">{error || 'This authorization request is invalid.'}</p>}
    </section>
  </main>
}
