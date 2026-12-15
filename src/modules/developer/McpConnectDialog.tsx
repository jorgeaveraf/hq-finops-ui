import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type SyntheticEvent } from 'react'
import { createPortal } from 'react-dom'
import { Check, Copy, Eye, EyeOff, LoaderCircle, Pencil, RotateCcw, X } from 'lucide-react'
import { apiRequest } from '../../api/finopsApi'
import { McpClientPicker } from './McpClientPicker'
import './mcp-connect.css'

type Client = { id: string; name: string }
type Connection = { status: 'ready' | 'configured' | 'unavailable' | 'not_configured'; resource?: string; clients?: Client[] }
type Manual = { add: string; login: string }
const tokenName = 'FINOPS_QBO_TOKEN'
const tokenCommand = (key: string) => `[Environment]::SetEnvironmentVariable("${tokenName}", "${key.replace(/[`"$]/g, '`$&')}", "User"); $env:${tokenName} = [Environment]::GetEnvironmentVariable("${tokenName}", "User")`
const maskedKey = (key: string) => key.length > 9 ? `${key.slice(0, 4)}••••••${key.slice(-5)}` : '••••••'
const codexVerify = 'codex mcp get finops-qbo'
const claudeVerify = 'claude mcp get finops-qbo'

function oauthCommands(client: Client, url: string): Manual | null {
  const name = client.name.toLowerCase()
  if (name.includes('claude code')) return {
    add: `claude mcp add --transport http --scope user finops-qbo ${url}`,
    login: 'claude mcp login finops-qbo',
  }
  if (name.includes('codex')) return {
    add: `codex mcp add finops-qbo --url ${url}`,
    login: 'codex mcp login finops-qbo',
  }
  return null
}

function Editor({ id, label, value, onChange, prose = false }: { id: string; label?: string; value: string; onChange: (value: string) => void; prose?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const fit = useCallback(() => {
    if (!ref.current) return
    ref.current.style.height = 'auto'
    ref.current.style.height = `${ref.current.scrollHeight + 2}px`
  }, [])
  useLayoutEffect(fit, [value, fit])
  useEffect(() => {
    const details = ref.current?.closest('details')
    window.addEventListener('resize', fit)
    details?.addEventListener('toggle', fit)
    return () => { window.removeEventListener('resize', fit); details?.removeEventListener('toggle', fit) }
  }, [fit])
  return <textarea ref={ref} id={id} rows={1} wrap="soft" aria-label={label} className={`mcp-connect-editor${prose ? ' is-prose' : ''}`} value={value}
    onChange={(event) => onChange(event.target.value)} spellCheck={false} />
}

export function McpConnectDialog({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLElement>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose }, [onClose])
  const [connection, setConnection] = useState<Connection | null>(null)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [workflow, setWorkflow] = useState<'agentic' | 'traditional'>('agentic')
  const [mode, setMode] = useState<'oauth' | 'api-key'>('oauth')
  const [selectedId, setSelectedId] = useState('')
  const [copied, setCopied] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [apiKey, setApiKey] = useState('')
  const [keyVisible, setKeyVisible] = useState(false)
  const keyInputRef = useRef<HTMLInputElement>(null)

  const load = () => {
    setLoading(true)
    setError(false)
    apiRequest<Connection>('/developer/mcp-connection')
      .then(setConnection).catch(() => setError(true)).finally(() => setLoading(false))
  }
  useEffect(() => {
    let active = true
    apiRequest<Connection>('/developer/mcp-connection')
      .then((result) => { if (active) setConnection(result) })
      .catch(() => { if (active) setError(true) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousBodyOverflow = document.body.style.overflow
    const previousRootOverflow = document.documentElement.style.overflow
    const appRoot = document.getElementById('root')
    const wasInert = appRoot?.inert || false
    if (appRoot) appRoot.inert = true
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'
    dialogRef.current?.querySelector<HTMLElement>('button')?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { onCloseRef.current(); return }
      if (event.key !== 'Tab' || !dialogRef.current) return
      if (document.querySelector('.mcp-connect-client-options')?.contains(document.activeElement)) return
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled),input,textarea,summary,[tabindex="0"]')]
        .filter((element) => element.getClientRects().length > 0 && element.tabIndex >= 0)
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (!first || !last) return
      if (event.shiftKey && (document.activeElement === first || !dialogRef.current.contains(document.activeElement))) {
        event.preventDefault(); last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !dialogRef.current.contains(document.activeElement))) {
        event.preventDefault(); first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (appRoot) appRoot.inert = wasInert
      document.body.style.overflow = previousBodyOverflow
      document.documentElement.style.overflow = previousRootOverflow
      previousFocus?.focus()
    }
  }, [])

  const url = connection?.resource || ''
  const clients = (connection?.clients || []).filter((item) => !item.name.toLowerCase().includes('antigravity'))
  const client = clients.find((item) => item.id === selectedId)
  const manual = client && url ? oauthCommands(client, url) : null
  const oauthPrompt = url
    ? `Connect to the FinOps MCP server at ${url} and name it finops-qbo. Use OAuth and attempt the connection. An initial HTTP 401 is the expected authorization challenge; follow the client's sign-in flow through FinOps, let me approve access there, then retry the connection.` : ''
  const apiKeyPrompt = url
    ? `Connect to the FinOps MCP server at ${url} and name it finops-qbo. Use a managed API key as a bearer token from the ${tokenName} environment variable. If the variable is missing, ask me for guidance before continuing.` : ''
  const prompt = mode === 'oauth' ? oauthPrompt : apiKeyPrompt
  const codexAddWithKey = `codex mcp add finops-qbo --url ${url} --bearer-token-env-var ${tokenName}`
  const claudeAddWithKey = `claude mcp add --transport http --scope user finops-qbo ${url} --header 'Authorization: Bearer \${${tokenName}}'`
  const isCodex = client?.name.toLowerCase().includes('codex') || false
  const advancedConfig = isCodex
    ? `[mcp_servers.finops-qbo]\nurl = "${url}"${mode === 'api-key' ? `\nbearer_token_env_var = "${tokenName}"` : ''}`
    : JSON.stringify({ mcpServers: { 'finops-qbo': { type: 'http', url,
      ...(mode === 'api-key' ? { headers: { Authorization: `Bearer \${${tokenName}}` } } : {}) } } }, null, 2)
  const openConfigCommand = isCodex
    ? String.raw`notepad "$env:USERPROFILE\.codex\config.toml"`
    : String.raw`notepad ".mcp.json"`
  const keyCommand = tokenCommand(apiKey || '<YOUR_MANAGED_API_KEY>')
  const keyCommandPreview = tokenCommand(apiKey ? (keyVisible ? apiKey : maskedKey(apiKey)) : '<YOUR_MANAGED_API_KEY>')

  const draftKey = (block: string) => `${workflow}:${mode}:${workflow === 'traditional' ? selectedId : ''}:${block}`
  const draftValue = (block: string, generated: string) => drafts[draftKey(block)] ?? generated
  const updateDraft = (block: string, value: string) => setDrafts((current) => ({ ...current, [draftKey(block)]: value }))
  const restoreDraft = (block: string) => setDrafts((current) => {
    const next = { ...current }
    delete next[draftKey(block)]
    return next
  })

  const copyText = async (value: string, kind: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(kind)
      window.setTimeout(() => setCopied((current) => current === kind ? null : current), 2000)
    } catch { setCopied(null) }
  }
  const copyButton = (value: string, kind: string, label: string, disabled = false) => <button type="button" className="mcp-connect-copy-action mcp-connect-icon-action" aria-label={copied === kind ? `${label} copied` : label} title={copied === kind ? `${label} copied` : label} disabled={disabled} onClick={() => void copyText(value, kind)}>
    {copied === kind ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}<span className="icon-first-label" aria-hidden="true">{copied === kind ? 'Copied' : label}</span>
  </button>
  const editButton = (id: string, label: string) => <button type="button" className="mcp-connect-icon-action" aria-label={`Edit ${label}`} title={`Edit ${label}`} onClick={() => document.getElementById(id)?.focus()}>
    <Pencil size={15} aria-hidden="true" /><span className="icon-first-label" aria-hidden="true">Edit</span>
  </button>

  const editableBlock = (block: string, title: string, generated: string, copyLabel: string) => {
    const value = draftValue(block, generated)
    const key = draftKey(block)
    const edited = value !== generated
    const id = `mcp-editor-${key.replace(/[^a-z0-9-]/gi, '-')}`
    const step = /^(\d+)\. (.+)$/.exec(title)
    return <div className={`mcp-connect-config-block${edited ? ' is-edited' : ''}${step ? ' is-step' : ''}`} key={key}>
      <div className="mcp-connect-field-heading"><div className="mcp-connect-field-title">{step && <span className="mcp-connect-step-number" aria-hidden="true">{step[1]}</span>}<label htmlFor={id}>{step ? step[2] : title}</label>{edited && <span className="mcp-connect-modified">Edited</span>}</div></div>
      <div className="mcp-connect-editor-shell">
        <div className="mcp-connect-editor-row">
          <Editor id={id} label={title} value={value} onChange={(next) => updateDraft(block, next)} />
          <div className="mcp-connect-field-actions">{edited && <button type="button" className="mcp-connect-icon-action" aria-label={`Restore ${title}`} title={`Restore ${title}`} onClick={() => restoreDraft(block)}><RotateCcw size={15} aria-hidden="true" /><span className="icon-first-label" aria-hidden="true">Restore</span></button>}
            {editButton(id, title)}
            {copyButton(value, key, copyLabel)}</div>
        </div>
      </div>
    </div>
  }

  const revealAdvanced = (event: SyntheticEvent<HTMLDetailsElement>) => {
    const details = event.currentTarget
    if (!details.open) return
    requestAnimationFrame(() => {
      const panel = details.closest<HTMLElement>('.mcp-connect-panel')
      const summary = details.querySelector('summary')
      if (!panel || !summary) return
      const panelBounds = panel.getBoundingClientRect()
      const summaryBounds = summary.getBoundingClientRect()
      const detailsBounds = details.getBoundingClientRect()
      const hidden = detailsBounds.bottom - panelBounds.bottom + 12
      const room = summaryBounds.top - panelBounds.top - 12
      const distance = Math.min(hidden, room)
      if (distance > 0) panel.scrollTo({ top: panel.scrollTop + distance,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    })
  }

  const advancedOptions = client && <div className="mcp-connect-advanced">
    <details onToggle={revealAdvanced}>
      <summary>Manual configuration (advanced)</summary>
      <div className="mcp-connect-advanced-content">
        <p className="mcp-connect-advanced-destination">{isCodex ? '~/.codex/config.toml' : '.mcp.json'}</p>
        {editableBlock('open-config', 'Open configuration file', openConfigCommand, 'Copy open command')}
        {editableBlock('advanced-config', isCodex ? 'Configuration TOML' : 'Configuration JSON', advancedConfig, isCodex ? 'Copy TOML' : 'Copy JSON')}
      </div>
    </details>
    {isCodex && <details onToggle={revealAdvanced}>
      <summary>Codex Desktop values</summary>
      <div className="mcp-connect-advanced-content">
        {editableBlock('desktop-url', 'MCP server URL', url, 'Copy URL')}
        {mode === 'api-key' && editableBlock('desktop-token-variable', 'Bearer token environment variable', tokenName, 'Copy variable name')}
      </div>
    </details>}
  </div>

  const selectWorkflow = (next: 'agentic' | 'traditional') => {
    setWorkflow(next)
    setCopied(null)
    document.getElementById(`mcp-connect-${next}-tab`)?.focus()
  }
  const onWorkflowKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const next = event.key === 'ArrowRight' || event.key === 'End' ? 'traditional'
      : event.key === 'ArrowLeft' || event.key === 'Home' ? 'agentic' : null
    if (next) { event.preventDefault(); selectWorkflow(next) }
  }

  return createPortal(<div className="mcp-connect-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="mcp-connect-title" className="mcp-connect-dialog">
      <header className="mcp-connect-header"><h2 id="mcp-connect-title">Connect to our MCP</h2>
        <button type="button" className="mcp-connect-icon-action" aria-label="Close dialog" title="Close dialog" onClick={onClose}><X size={18} aria-hidden="true" /><span className="icon-first-label" aria-hidden="true">Close</span></button></header>
      <div className="mcp-connect-tabs" role="tablist" aria-label="Development approach">
        <button id="mcp-connect-agentic-tab" type="button" role="tab" tabIndex={workflow === 'agentic' ? 0 : -1} aria-selected={workflow === 'agentic'} aria-controls="mcp-connect-panel" onKeyDown={onWorkflowKeyDown} onClick={() => selectWorkflow('agentic')}>Agentic development</button>
        <button id="mcp-connect-traditional-tab" type="button" role="tab" tabIndex={workflow === 'traditional' ? 0 : -1} aria-selected={workflow === 'traditional'} aria-controls="mcp-connect-panel" onKeyDown={onWorkflowKeyDown} onClick={() => selectWorkflow('traditional')}>Traditional development</button>
      </div>
      {loading && <div role="status" className="mcp-connect-state"><LoaderCircle className="animate-spin" size={18} />Loading connection details…</div>}
      {!loading && (error || !url || connection?.status === 'not_configured') && <div role="alert" className="mcp-connect-state">
        Could not load the MCP server URL. <button type="button" onClick={load}>Retry</button></div>}
      {!loading && !error && url && connection?.status !== 'not_configured' && <div id="mcp-connect-panel" className="mcp-connect-panel" role="tabpanel" aria-labelledby={`mcp-connect-${workflow}-tab`}>
        <div className={`mcp-connect-context${workflow === 'traditional' ? ' with-provider' : ''}`}>
          <div className="mcp-connect-auth">
            <div className="mcp-connect-auth-label">Authentication</div>
            <div className="mcp-connect-auth-options" role="group" aria-label="Authentication">
              <button type="button" aria-pressed={mode === 'oauth'} onClick={() => { setMode('oauth'); setCopied(null) }}>OAuth</button>
              <button type="button" aria-pressed={mode === 'api-key'} onClick={() => { setMode('api-key'); setCopied(null) }}>API key</button>
            </div>
          </div>
          {workflow === 'traditional' && <McpClientPicker clients={clients} value={selectedId} onChange={(value) => { setSelectedId(value); setCopied(null) }} />}
        </div>
        {workflow === 'agentic' ? <>
          <div className="mcp-connect-primary">
            <div className="mcp-connect-prompt-heading">
              <div className="mcp-connect-field-title"><h3>Automatic setup prompt</h3>{draftValue('prompt', prompt) !== prompt && <span className="mcp-connect-modified">Edited</span>}</div>
            </div>
            <div className="mcp-connect-prompt-content">
              <p className="mcp-connect-prompt-guidance">Send this prompt to your AI agent.</p>
              <div className="mcp-connect-editor-shell">
                <div className="mcp-connect-editor-row">
                  <Editor id={`mcp-editor-prompt-${mode}`} label="Automatic setup prompt" value={draftValue('prompt', prompt)} onChange={(next) => updateDraft('prompt', next)} prose />
                  <div className="mcp-connect-field-actions">
                    {draftValue('prompt', prompt) !== prompt && <button type="button" className="mcp-connect-icon-action" aria-label="Restore prompt" title="Restore prompt" onClick={() => restoreDraft('prompt')}><RotateCcw size={15} aria-hidden="true" /><span className="icon-first-label" aria-hidden="true">Restore</span></button>}
                    {editButton(`mcp-editor-prompt-${mode}`, 'prompt')}
                    {copyButton(draftValue('prompt', prompt), draftKey('prompt'), 'Copy prompt')}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </> : <>
          {!client && <p className="mcp-connect-empty">Select an LLM provider to see its setup instructions.</p>}
          {client && mode === 'oauth' && manual && <div className="mcp-connect-traditional-content">
            <p className="mcp-connect-group-context">Run these commands in your terminal, in order.</p>
            {editableBlock('add', '1. Add server', manual.add, 'Copy command')}
            {editableBlock('login', '2. Sign in', manual.login, 'Copy command')}
            <div className="mcp-connect-config-block is-step mcp-connect-action-step">
              <span className="mcp-connect-step-number" aria-hidden="true">3</span>
              <span>Approve access when FinOps opens.</span>
            </div>
            {advancedOptions}
          </div>}
          {client && mode === 'api-key' && <div className="mcp-connect-traditional-content">
            <div className="mcp-connect-config-block is-step mcp-connect-key-step">
              <div className="mcp-connect-field-heading">
                <div className="mcp-connect-field-title"><span className="mcp-connect-step-number" aria-hidden="true">1</span><label htmlFor="mcp-connect-api-key">Set API key</label></div>
              </div>
              <div className="mcp-connect-editor-shell mcp-connect-key-input-shell">
                <input ref={keyInputRef} id="mcp-connect-api-key" type={keyVisible ? 'text' : 'password'} autoComplete="off" spellCheck={false} value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="Paste your managed API key" />
                <div className="mcp-connect-field-actions">
                  <button type="button" className="mcp-connect-icon-action" aria-label={keyVisible ? 'Hide API key' : 'Show API key'} title={keyVisible ? 'Hide API key' : 'Show API key'} onClick={() => setKeyVisible((current) => !current)}>{keyVisible ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}<span className="icon-first-label" aria-hidden="true">{keyVisible ? 'Hide' : 'Show'}</span></button>
                  <button type="button" className="mcp-connect-icon-action" aria-label="Reset API key entry" title="Reset API key entry" disabled={!apiKey} onClick={() => { setApiKey(''); setKeyVisible(false); keyInputRef.current?.focus() }}><RotateCcw size={15} aria-hidden="true" /><span className="icon-first-label" aria-hidden="true">Reset</span></button>
                </div>
              </div>
            </div>
            <div className="mcp-connect-config-block is-step">
              <div className="mcp-connect-field-heading"><div className="mcp-connect-field-title"><span className="mcp-connect-step-number" aria-hidden="true">2</span><span className="mcp-connect-step-title">Set environment variable</span></div></div>
              <div className="mcp-connect-editor-shell mcp-connect-preview-shell">
                <pre className="mcp-connect-command-preview" aria-label="PowerShell command preview">{keyCommandPreview}</pre>
                <div className="mcp-connect-field-actions">
                  {copyButton(keyCommand, 'api-key-command', 'Copy PowerShell command')}
                </div>
              </div>
            </div>
            {client.name.toLowerCase().includes('codex') ? <>
              {editableBlock('add-with-key', '3. Add server', codexAddWithKey, 'Copy Codex command')}
              {editableBlock('verify', '4. Verify', codexVerify, 'Copy verification command')}
            </> : <>
              {editableBlock('add-with-key', '3. Add server', claudeAddWithKey, 'Copy Claude command')}
              {editableBlock('verify', '4. Verify', claudeVerify, 'Copy verification command')}
            </>}
            {advancedOptions}
          </div>}
        </>}
      </div>}
      <span className="sr-only" role="status" aria-live="polite">{copied ? 'Copied to clipboard' : ''}</span>
    </section>
  </div>, document.body)
}
