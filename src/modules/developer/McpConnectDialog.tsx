import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, ExternalLink, LoaderCircle, RefreshCw, X } from 'lucide-react'
import { apiRequest } from '../../api/finopsApi'
import './mcp-connect.css'

type Client = { id: string; name: string; redirectUris: string[] }
type Connection = { status: 'ready' | 'configured' | 'unavailable' | 'not_configured'; issuer?: string; resource?: string; clients?: Client[] }

function instructions(client: Client, resource: string): { label: string; text: string; next: string } {
  const name = client.name.toLowerCase()
  if (name.includes('claude code') || client.id.includes('claude-code')) {
    const callback = client.redirectUris.find((uri) => uri.startsWith('http://localhost:'))
    const callbackPort = callback ? Number(new URL(callback).port) : undefined
    return {
      label: '1. Add this entry under mcpServers in your project .mcp.json',
      text: JSON.stringify({ 'finops-qbo': { type: 'http', url: resource,
        oauth: { clientId: client.id, ...(callbackPort ? { callbackPort } : {}) } } }, null, 2),
      next: '2. For local HTTPS, start Claude Code with NODE_EXTRA_CA_CERTS pointing to the public mkcert rootCA.pem. 3. Open /mcp, choose finops-qbo and approve access in FinOps.',
    }
  }
  if (name.includes('codex')) return {
    label: '1. Run these commands in your terminal',
    text: `codex mcp add finops-qbo --url ${resource} --oauth-client-id ${client.id}\ncodex mcp login finops-qbo`,
    next: '2. Approve access in FinOps. 3. Open a new Codex session and use the available QBO tools.',
  }
  if (name.includes('antigravity')) return {
    label: '1. Enter these values in your MCP server settings',
    text: JSON.stringify({ serverUrl: resource, oauth: { clientId: client.id } }, null, 2),
    next: '2. Connect the server. 3. Approve access in FinOps when your client opens the browser.',
  }
  return {
    label: 'Use these values in your MCP client',
    text: JSON.stringify({ url: resource, oauth: { clientId: client.id, scope: 'mcp' } }, null, 2),
    next: 'Use OAuth authorization code with PKCE and approve access in FinOps.',
  }
}

export function McpConnectDialog({ onClose }: { onClose: () => void }) {
  const [connection, setConnection] = useState<Connection | null>(null)
  const [error, setError] = useState(false)
  const [selectedId, setSelectedId] = useState('')
  const [copied, setCopied] = useState(false)
  const [loading, setLoading] = useState(true)
  const load = () => {
    setLoading(true)
    setError(false)
    apiRequest<Connection>('/developer/mcp-connection').then((result) => {
      setConnection(result)
      setSelectedId((current) => result.clients?.some((client) => client.id === current) ? current : result.clients?.[0]?.id || '')
    }).catch(() => setError(true)).finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [])
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])
  const selected = connection?.clients?.find((client) => client.id === selectedId)
  const claudeNeedsHttps = Boolean(selected && (selected.name.toLowerCase().includes('claude') || selected.id.includes('claude'))
    && connection?.issuer && !connection.issuer.startsWith('https://'))
  const setup = useMemo(() => selected && connection?.resource ? instructions(selected, connection.resource) : null,
    [selected, connection?.resource])
  const copy = async () => {
    if (!setup) return
    try { await navigator.clipboard.writeText(setup.text); setCopied(true); window.setTimeout(() => setCopied(false), 2000) }
    catch { setCopied(false) }
  }

  return <div className="mcp-connect-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section role="dialog" aria-modal="true" aria-labelledby="mcp-connect-title" className="mcp-connect-dialog">
      <header className="mcp-connect-header"><div><h2 id="mcp-connect-title">Connect an MCP client</h2>
        <p>Use your FinOps sign-in and current Gateway permissions. No API key is needed.</p></div>
        <button type="button" aria-label="Close" onClick={onClose}><X size={18} /></button></header>
      {loading && <div role="status" className="mcp-connect-state"><LoaderCircle className="animate-spin" size={18} />Checking MCP availability…</div>}
      {!loading && (error || connection?.status === 'not_configured') && <div role="alert" className="mcp-connect-state">
        {error ? 'Could not check the MCP connection.' : 'MCP OAuth is not configured for this FinOps deployment.'}
        <button type="button" onClick={load}><RefreshCw size={15} /> Retry</button></div>}
      {!loading && connection && connection.status !== 'not_configured' && <>
        <div className="mcp-connect-status" role="status"><span className={`mcp-connect-dot ${connection.status}`} />
          {connection.status === 'ready' ? 'MCP server ready' : connection.status === 'unavailable'
            ? 'MCP server is unavailable' : 'OAuth configured; server status unavailable'}
          <button type="button" onClick={load} aria-label="Check again"><RefreshCw size={15} /></button></div>
        <div className="mcp-connect-field"><span>Client</span><div className="mcp-connect-clients" role="group" aria-label="MCP client">
          {connection.clients?.map((client) => <button key={client.id} type="button" aria-pressed={client.id === selectedId}
            onClick={() => { setSelectedId(client.id); setCopied(false) }}>{client.name}</button>)}
        </div></div>
        {claudeNeedsHttps && <p role="alert" className="mcp-connect-next">Claude requires an HTTPS FinOps sign-in URL. Start the local HTTPS OAuth stack before connecting.</p>}
        {setup && !claudeNeedsHttps ? <><div className="mcp-connect-field"><div className="mcp-connect-field-heading"><span>{setup.label}</span>
          <button type="button" onClick={copy}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Copied' : 'Copy'}</button></div>
          <pre tabIndex={0}>{setup.text}</pre></div><p className="mcp-connect-next">{setup.next}</p></>
          : !claudeNeedsHttps && <p className="mcp-connect-next">No preconfigured clients are available. Ask your administrator to register your MCP client.</p>}
        <p className="mcp-connect-footnote">This localhost MCP URL works only for a client running on this computer. Cloud clients need a published HTTPS endpoint.</p>
      </>}
      <footer className="mcp-connect-footer"><a href="https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization" target="_blank" rel="noreferrer">About MCP OAuth <ExternalLink size={13} /></a>
        <button type="button" onClick={onClose}>Done</button></footer>
    </section>
  </div>
}
