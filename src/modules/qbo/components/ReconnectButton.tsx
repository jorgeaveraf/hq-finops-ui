import { useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { Check, Copy, ExternalLink, Link2, LoaderCircle, X } from 'lucide-react'
import { Button } from '../../../components/Button'
import { AuthContext } from '../../auth/AuthContext'
import gmailIcon from '../../../assets/gmail.svg'
import slackIcon from '../../../assets/slack.svg'
import { describeGatewayError, fetchReconnectLink } from '../api/qboGatewayClient'
import type { QboEnvironment } from '../api/qboGatewayClient'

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
  const signedInEmail = useContext(AuthContext)?.user?.email
  const [link, setLink] = useState<LinkState | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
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

  const close = () => {
    requestId.current += 1
    setLink(null)
    setFeedback(null)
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

  const copyLink = async (url: string, forSlack = false) => {
    try {
      await navigator.clipboard.writeText(url)
      setFeedback(forSlack ? 'Link copied. Choose a conversation in Slack and paste it.' : 'Link copied to clipboard.')
    } catch {
      setFeedback('Could not copy the link. Use Copy link and allow clipboard access, then try again.')
    }
  }

  const emailSubject = `Connect QuickBooks${entityName ? ` · ${entityName}` : ''}`
  const emailBody = link?.shareUrl
    ? `Please connect ${entityName ?? 'this entity'} to QuickBooks (${link.environment === 'prod' ? 'Production' : 'Sandbox'}). Open the link below and sign in to the correct QuickBooks company:\n\n${link.shareUrl}\n\nThis link is available for 24 hours.`
    : ''
  const gmailHref = link?.shareUrl ? `https://mail.google.com/mail/u/?${signedInEmail ? `authuser=${encodeURIComponent(signedInEmail)}&` : ''}view=cm&fs=1&su=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}` : undefined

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
        className="fixed left-1/2 top-1/2 m-0 max-h-[90vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/50 backdrop:backdrop-blur-sm"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
          <div>
            <h2 ref={titleRef} tabIndex={-1} id={titleId} className="text-lg font-semibold text-slate-900 outline-none">{mode === 'connect' ? 'Connect' : 'Reconnect'} QuickBooks</h2>
            <p className="mt-1 text-sm text-slate-600">{entityName ?? 'This entity'} · {link.environment === 'prod' ? 'Production' : 'Sandbox'}</p>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-hq-teal"><X className="h-5 w-5" aria-hidden="true" /></button>
        </div>
        <div className="px-6 py-6">
          {isLoading && <div role="status" className="flex items-center gap-3 text-sm text-slate-700"><LoaderCircle className="h-5 w-5 animate-spin text-hq-teal motion-reduce:animate-none" aria-hidden="true" />Getting your QuickBooks link…</div>}
          {link.error && <div className="space-y-4"><p role="alert" className="text-sm text-rose-700">{link.error}</p><Button type="button" variant="secondary" size="sm" onClick={() => void startAuthorization(link.environment)}>Try again</Button></div>}
          {link.url && <>
            <div role="group" aria-label="Connection options" className="grid grid-cols-4 gap-2">
              <a href={link.url} target="_blank" rel="noopener noreferrer" aria-label="Open QuickBooks" onClick={() => { onAuthorizationStarted?.(); setFeedback('QuickBooks opened in a new tab.') }} className={clsx(optionClass, 'bg-hq-teal/5 text-hq-teal')}><ExternalLink className={iconClass} aria-hidden="true" /><span className="icon-first-label">Open</span></a>
              <button type="button" aria-label="Copy link" disabled={!link.shareUrl} onClick={() => void copyLink(link.shareUrl!)} className={optionClass}><Copy className={iconClass} aria-hidden="true" /><span className="icon-first-label">Copy</span></button>
              <a href={link.shareUrl ? SLACK_URL : undefined} aria-label="Copy & open Slack" aria-disabled={!link.shareUrl} target="_blank" rel="noopener noreferrer" onClick={(event) => { if (!link.shareUrl) { event.preventDefault(); return }; void copyLink(link.shareUrl, true) }} className={clsx(optionClass, !link.shareUrl && 'pointer-events-none opacity-50')}><img src={slackIcon} alt="" className="h-5 w-5 shrink-0" /><span className="icon-first-label">Slack</span></a>
              <a href={gmailHref} aria-label="Compose in Gmail" aria-disabled={!link.shareUrl} target="_blank" rel="noopener noreferrer" className={clsx(optionClass, !link.shareUrl && 'pointer-events-none opacity-50')}><img src={gmailIcon} alt="" className="h-5 w-5 shrink-0" /><span className="icon-first-label">Gmail</span></a>
            </div>
            {link.shareUrl && <p className="mt-4 text-center text-xs text-slate-500">Share link expires in 24 hours</p>}
            {!link.shareUrl && <p role="status" className="mt-3 text-sm text-amber-800">Sharing is unavailable right now. You can still open QuickBooks directly.</p>}
            {feedback && <p role="status" className={clsx('mt-4 flex items-start gap-2 text-sm', feedback.startsWith('Could not') ? 'text-rose-700' : 'text-slate-600')}>{!feedback.startsWith('Could not') && <Check className="mt-0.5 h-4 w-4 shrink-0 text-hq-teal" aria-hidden="true" />}{feedback}</p>}
          </>}
        </div>
      </dialog>}
    </div>
  )
}
