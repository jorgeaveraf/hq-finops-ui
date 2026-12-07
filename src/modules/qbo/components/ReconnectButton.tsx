import { useEffect, useId, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { ArrowLeft, Check, Copy, ExternalLink, Link2, LoaderCircle, Send, X } from 'lucide-react'
import { Button } from '../../../components/Button'
import { apiRequest } from '../../../api/finopsApi'
import gmailIcon from '../../../assets/gmail.svg'
import slackIcon from '../../../assets/slack.svg'
import { describeGatewayError, fetchReconnectLink } from '../api/qboGatewayClient'
import type { QboEnvironment } from '../api/qboGatewayClient'
import { slackConnectionMessage } from './slackConnectionMessage'

type ReconnectButtonProps = {
  clientId: string
  entityName?: string
  environment?: QboEnvironment | string
  environments?: ReadonlyArray<QboEnvironment | string>
  mode?: 'connect' | 'reconnect'
  className?: string
  compact?: boolean
  onAuthorizationStarted?: () => void
}

type LinkState = { environment: string; url: string | null; shareUrl: string | null; error: string | null }
const MIN_PREPARATION_MS = 750
const SLACK_URL = 'https://app.slack.com/client/'
type EmailPreview = { from: string; subject: string; text: string; html: string }

export function ReconnectButton({
  clientId,
  entityName,
  environment,
  environments,
  mode = 'reconnect',
  className,
  compact = false,
  onAuthorizationStarted,
}: ReconnectButtonProps) {
  const [link, setLink] = useState<LinkState | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [gmailBusy, setGmailBusy] = useState(false)
  const [emailPreview, setEmailPreview] = useState<EmailPreview | null>(null)
  const [recipient, setRecipient] = useState('')
  const [slackBusy, setSlackBusy] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const previewObserverRef = useRef<ResizeObserver | null>(null)
  const requestId = useRef(0)
  const titleId = useId()
  const isOpen = link !== null
  const isLoading = isOpen && !link.url && !link.error

  const envOptions = useMemo(() => {
    if (environments?.length) return [...environments]
    return environment ? [environment] : []
  }, [environments, environment])

  useEffect(() => {
    if (!isOpen) return
    const dialog = dialogRef.current
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (typeof dialog?.showModal === 'function') dialog.showModal()
    else dialog?.setAttribute('open', '')
    titleRef.current?.focus()
    return () => {
      if (typeof dialog?.close === 'function' && dialog.open) dialog.close()
      else dialog?.removeAttribute('open')
      if (previousFocus?.isConnected) previousFocus.focus()
    }
  }, [isOpen])

  useEffect(() => () => previewObserverRef.current?.disconnect(), [])
  useEffect(() => {
    if (!emailPreview) previewObserverRef.current?.disconnect()
  }, [emailPreview])

  const sizeEmailPreview = (frame: HTMLIFrameElement) => {
    previewObserverRef.current?.disconnect()
    const document = frame.contentDocument
    if (!document?.body) return
    const resize = () => {
      frame.style.height = `${Math.ceil(Math.max(document.body.scrollHeight, document.documentElement.scrollHeight))}px`
    }
    resize()
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(resize)
      observer.observe(document.body)
      previewObserverRef.current = observer
    }
  }

  const close = () => {
    requestId.current += 1
    setLink(null)
    setFeedback(null)
    setEmailPreview(null)
    setRecipient('')
  }

  const startAuthorization = async (env: QboEnvironment | string) => {
    const currentRequest = ++requestId.current
    setFeedback(null)
    setLink({ environment: env, url: null, shareUrl: null, error: null })
    const [result] = await Promise.allSettled([
      fetchReconnectLink({ clientId, environment: env as QboEnvironment }),
      new Promise<void>((resolve) => window.setTimeout(resolve, MIN_PREPARATION_MS)),
    ])
    if (currentRequest !== requestId.current) return
    if (result.status === 'rejected') {
      setLink({ environment: env, url: null, shareUrl: null, error: describeGatewayError(result.reason, `Unable to prepare the QuickBooks ${mode === 'connect' ? 'connection' : 'reconnect'} link.`) })
      return
    }
    try {
      const url = result.value.redirect_url ? new URL(result.value.redirect_url) : null
      if (!url || url.protocol !== 'https:') throw new Error('The QuickBooks authorization link is invalid.')
      const shareUrl = result.value.share_url ? new URL(result.value.share_url) : null
      const validShareUrl = shareUrl?.origin === window.location.origin && /^\/automations\/api\/qbo\/share\/[A-Za-z0-9_-]{32}$/.test(shareUrl.pathname)
      setLink({ environment: env, url: url.href, shareUrl: validShareUrl ? shareUrl.href : null, error: null })
    } catch (error) {
      setLink({ environment: env, url: null, shareUrl: null, error: describeGatewayError(error, 'The QuickBooks authorization link is invalid.') })
    }
  }

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      setFeedback('Link copied to clipboard.')
    } catch {
      setFeedback('Could not copy the link. Use Copy link and allow clipboard access, then try again.')
    }
  }

  const openSlack = async () => {
    if (!link?.shareUrl || slackBusy) return
    setSlackBusy(true)
    setFeedback(null)
    let slackWindow: Window | null = null
    try {
      const copying = navigator.clipboard.writeText(slackConnectionMessage(link.shareUrl))
      slackWindow = window.open('about:blank', '_blank')
      if (slackWindow) slackWindow.opener = null
      await copying
      if (slackWindow && !slackWindow.closed) slackWindow.location.replace(SLACK_URL)
      else window.location.assign(SLACK_URL)
      setFeedback('Message copied. Choose a conversation in Slack and paste it.')
    } catch {
      slackWindow?.close()
      setFeedback('Could not copy the message. Allow clipboard access and try again.')
    } finally {
      setSlackBusy(false)
    }
  }

  const openEmailPreview = async () => {
    if (!link?.shareUrl || gmailBusy) return
    setGmailBusy(true)
    setFeedback(null)
    try {
      const shareToken = link.shareUrl.split('/').at(-1)
      const preview = await apiRequest<EmailPreview>('/auth/google/gmail/preview', {
        method: 'POST', body: JSON.stringify({ shareToken }),
      })
      setEmailPreview(preview)
    } catch (error) {
      setFeedback(describeGatewayError(error, 'Could not load the email preview.'))
    } finally {
      setGmailBusy(false)
    }
  }

  const sendEmail = async () => {
    if (!link?.shareUrl || !emailPreview || gmailBusy) return
    setGmailBusy(true)
    setFeedback(null)
    try {
      const result = await apiRequest<{ authorization_url: string }>('/auth/google/gmail/send/start', {
        method: 'POST', body: JSON.stringify({ shareToken: link.shareUrl.split('/').at(-1), recipient: recipient.trim() }),
      })
      const authorization = new URL(result.authorization_url)
      if (authorization.protocol !== 'https:' || authorization.hostname !== 'accounts.google.com') throw new Error('Invalid Google authorization URL')
      window.location.assign(authorization.href)
    } catch (error) {
      setFeedback(describeGatewayError(error, 'Could not start the email send.'))
      setGmailBusy(false)
    }
  }

  const optionClass = 'icon-first-action connection-option w-full rounded-xl px-2 py-3 text-center text-xs font-medium text-slate-800 transition-colors hover:bg-hq-teal/5 hover:text-hq-teal focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal disabled:cursor-not-allowed disabled:opacity-50'
  const iconClass = 'h-5 w-5 shrink-0 text-hq-teal'

  return (
    <div className={clsx(className)}>
      {envOptions.length === 0 ? (
        <p className="text-sm text-slate-600">No environment is available for this connection.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {envOptions.map((env) => (
            <Button key={env} type="button" variant={compact && mode === 'reconnect' ? 'secondary' : 'primary'} size="sm" className={compact ? 'icon-first-action' : undefined} icon={compact ? <Link2 className="h-4 w-4" aria-hidden="true" /> : undefined} aria-label={envOptions.length === 1 ? `${mode === 'connect' ? 'Connect' : 'Reconnect'} QuickBooks` : `${mode === 'connect' ? 'Connect' : 'Reconnect'} ${env}`} disabled={isOpen} onClick={() => void startAuthorization(env)}>
              <span className={compact ? 'icon-first-label' : undefined}>{envOptions.length === 1
                ? mode === 'connect' ? 'Connect QuickBooks' : 'Reconnect QuickBooks'
                : `${mode === 'connect' ? 'Connect' : 'Reconnect'} ${env}`}</span>
            </Button>
          ))}
        </div>
      )}
      {isOpen && <dialog
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby={titleId}
        onCancel={(event) => { event.preventDefault(); close() }}
        onClick={(event) => { if (event.target === event.currentTarget) close() }}
        className={clsx('fixed left-1/2 top-1/2 m-0 flex max-h-[90vh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/50 backdrop:backdrop-blur-sm', emailPreview ? 'max-w-2xl' : 'max-w-lg')}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
          <div>
            <h2 ref={titleRef} tabIndex={-1} id={titleId} className="text-lg font-semibold text-slate-900 outline-none">{emailPreview ? 'Review email invitation' : `${mode === 'connect' ? 'Connect' : 'Reconnect'} QuickBooks`}</h2>
            <p className="mt-1 text-sm text-slate-600">{entityName ?? 'This entity'} · {link.environment === 'prod' ? 'Production' : 'Sandbox'}</p>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-hq-teal"><X className="h-5 w-5" aria-hidden="true" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
          {isLoading && <div role="status" className="flex items-center gap-3 text-sm text-slate-700"><LoaderCircle className="h-5 w-5 animate-spin text-hq-teal motion-reduce:animate-none" aria-hidden="true" />Getting your QuickBooks link…</div>}
          {link.error && <div className="space-y-4"><p role="alert" className="text-sm text-rose-700">{link.error}</p><Button type="button" variant="secondary" size="sm" onClick={() => void startAuthorization(link.environment)}>Try again</Button></div>}
          {link.url && !emailPreview && <>
            <div role="group" aria-label="Connection options" className="grid grid-cols-4 gap-2">
              <a href={link.url} target="_blank" rel="noopener noreferrer" aria-label="Open QuickBooks" onClick={() => { onAuthorizationStarted?.(); setFeedback('QuickBooks opened in a new tab.') }} className={clsx(optionClass, 'bg-hq-teal/5 text-hq-teal')}><ExternalLink className={iconClass} aria-hidden="true" /><span className="icon-first-label">Open</span></a>
              <button type="button" aria-label="Copy link" disabled={!link.shareUrl} onClick={() => void copyLink(link.shareUrl!)} className={optionClass}><Copy className={iconClass} aria-hidden="true" /><span className="icon-first-label">Copy</span></button>
              <button type="button" aria-label="Copy message & open Slack" disabled={!link.shareUrl || slackBusy} onClick={() => void openSlack()} className={optionClass}><img src={slackIcon} alt="" className="h-5 w-5 shrink-0" /><span className="icon-first-label">Slack</span></button>
              <button type="button" aria-label="Review Gmail invitation" disabled={!link.shareUrl || gmailBusy} onClick={() => void openEmailPreview()} className={optionClass}><img src={gmailIcon} alt="" className="h-5 w-5 shrink-0" /><span className="icon-first-label">Gmail</span></button>
            </div>
            {link.shareUrl && <p className="mt-4 text-center text-xs text-slate-500">Share link expires in 24 hours</p>}
            {!link.shareUrl && <p role="status" className="mt-3 text-sm text-amber-800">Sharing is unavailable right now. You can still open QuickBooks directly.</p>}
            {feedback && <p role="status" className={clsx('mt-4 flex items-start gap-2 text-sm', feedback.startsWith('Could not') ? 'text-rose-700' : 'text-slate-600')}>{!feedback.startsWith('Could not') && <Check className="mt-0.5 h-4 w-4 shrink-0 text-hq-teal" aria-hidden="true" />}{feedback}</p>}
          </>}
          {emailPreview && <div className="space-y-4">
            <div className="grid gap-3 text-sm sm:grid-cols-[5rem_1fr] sm:items-center">
              <span className="font-medium text-slate-600">From</span><span className="break-all text-slate-900">{emailPreview.from}</span>
              <label htmlFor={`${titleId}-recipient`} className="font-medium text-slate-600">To</label>
              <input id={`${titleId}-recipient`} type="email" autoComplete="email" required value={recipient} onChange={(event) => setRecipient(event.target.value)} placeholder="client@example.com" className="input-base w-full" />
              <span className="font-medium text-slate-600">Subject</span><span className="text-slate-900">{emailPreview.subject}</span>
            </div>
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <iframe title="Email invitation preview" sandbox="allow-same-origin" onLoad={(event) => sizeEmailPreview(event.currentTarget)} srcDoc={`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;overflow:hidden}</style></head><body>${emailPreview.html}</body></html>`} className="pointer-events-none block h-px w-full border-0 bg-white" />
            </div>
            <p className="text-xs text-slate-500">This invitation will be sent from your Google account.</p>
            {feedback && <p role="alert" className="text-sm text-rose-700">{feedback}</p>}
          </div>}
        </div>
        {emailPreview && <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 bg-white px-6 py-4">
          <Button type="button" variant="secondary" size="sm" icon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />} disabled={gmailBusy} onClick={() => { setEmailPreview(null); setFeedback(null) }}>Back</Button>
          <Button type="button" variant="primary" size="sm" icon={gmailBusy ? <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />} disabled={gmailBusy || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.trim())} onClick={() => void sendEmail()}>{gmailBusy ? 'Continuing with Google…' : 'Send email'}</Button>
        </div>}
      </dialog>}
    </div>
  )
}
