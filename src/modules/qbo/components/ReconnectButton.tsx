import { useEffect, useId, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { ArrowLeft, Check, Copy, ExternalLink, Hash, Link2, LoaderCircle, LockKeyhole, Send, X } from 'lucide-react'
import { Button } from '../../../components/Button'
import { modalEnterAction } from '../../../components/modalEnterAction'
import { apiRequest } from '../../../api/finopsApi'
import gmailIcon from '../../../assets/gmail.svg'
import slackIcon from '../../../assets/slack.svg'
import { describeGatewayError, fetchReconnectLink } from '../api/qboGatewayClient'
import type { QboEnvironment } from '../api/qboGatewayClient'
import { formatEntityName } from '../utils'

type ReconnectButtonProps = {
  clientId: string
  entityName?: string
  clientGroup?: string | null
  clientGroupDisplayName?: string | null
  environment?: QboEnvironment | string
  environments?: ReadonlyArray<QboEnvironment | string>
  mode?: 'connect' | 'reconnect'
  className?: string
  compact?: boolean
  onAuthorizationStarted?: () => void
}

type LinkState = { environment: string; url: string | null; shareUrl: string | null; error: string | null }
const MIN_PREPARATION_MS = 750
type EmailPreview = { from: string; entityName: string; subject: string; text: string; html: string }
type SlackPerson = { id: string; name: string; email: string }
type SlackChannel = { id: string; name: string; private: boolean }
type SlackPreview = { text: string; nonce: string; entityName: string; blocks?: Array<{ type: string; text?: { text: string }; elements?: Array<{ text?: string | { text: string }; url?: string; style?: string }> }> }
type SlackStatus = { configured: boolean; connected: boolean; channelsConnected: boolean; user: { name: string; email: string } | null }
type SlackPending = { shareToken: string }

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
  const [selectedOption, setSelectedOption] = useState<'open' | 'copy' | 'slack' | 'gmail' | null>(null)
  const [gmailBusy, setGmailBusy] = useState(false)
  const [emailPreview, setEmailPreview] = useState<EmailPreview | null>(null)
  const [recipient, setRecipient] = useState('')
  const [invitationName, setInvitationName] = useState('')
  const [emailSubject, setEmailSubject] = useState('')
  const [slackBusy, setSlackBusy] = useState(false)
  const [slackPreview, setSlackPreview] = useState<SlackPreview | null>(null)
  const [slackStatus, setSlackStatus] = useState<SlackStatus | null>(null)
  const [slackPeople, setSlackPeople] = useState<SlackPerson[]>([])
  const [slackChannels, setSlackChannels] = useState<SlackChannel[]>([])
  const [slackTarget, setSlackTarget] = useState<'person' | 'channel'>('person')
  const [slackSearch, setSlackSearch] = useState('')
  const [slackRecipient, setSlackRecipient] = useState<SlackPerson | null>(null)
  const [slackChannel, setSlackChannel] = useState<SlackChannel | null>(null)
  const [slackSent, setSlackSent] = useState<string | null>(null)
  const formatName = (value: string) => value.replace(/_/g, ' ').split(/(\s+)/).map((part) =>
    /^\s+$/.test(part) || !part ? part : part === part.toUpperCase() ? part : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()).join('')
  const suggestedName = useMemo(() => formatEntityName(entityName) || 'Entity', [entityName])
  const invitationNameValid = invitationName.trim().length > 0 && invitationName.length <= 100
    && !/[\r\n<>_]/.test(invitationName) && invitationName.split(/\s+/).every((word) => word === word.toUpperCase()
      || word === word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
  const subjectValid = emailSubject.trim().length > 0 && emailSubject.length <= 150 && !/[\r\n<>]/.test(emailSubject)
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

  useEffect(() => {
    if (slackPreview || emailPreview) titleRef.current?.focus()
  }, [slackPreview, emailPreview])

  useEffect(() => () => previewObserverRef.current?.disconnect(), [])
  useEffect(() => {
    if (!link?.shareUrl || !invitationNameValid) return
    if (slackPreview && slackPreview.entityName !== invitationName) {
      let cancelled = false
      const timer = window.setTimeout(() => {
        void apiRequest<SlackPreview>('/auth/slack/preview', { method: 'POST', body: JSON.stringify({ shareToken: link.shareUrl!.split('/').at(-1), entityName: invitationName }) })
          .then((preview) => { if (!cancelled) setSlackPreview({ ...preview, entityName: preview.entityName || invitationName }) })
          .catch(() => { if (!cancelled) setFeedback('Could not update the invitation preview.') })
      }, 250)
      return () => { cancelled = true; window.clearTimeout(timer) }
    }
    if (emailPreview && subjectValid && (emailPreview.entityName !== invitationName || emailPreview.subject !== emailSubject)) {
      let cancelled = false
      const timer = window.setTimeout(() => {
        void apiRequest<EmailPreview>('/auth/google/gmail/preview', { method: 'POST', body: JSON.stringify({ shareToken: link.shareUrl!.split('/').at(-1), entityName: invitationName, subject: emailSubject }) })
          .then((preview) => { if (!cancelled) setEmailPreview({ ...preview, entityName: preview.entityName || invitationName }) })
          .catch(() => { if (!cancelled) setFeedback('Could not update the invitation preview.') })
      }, 250)
      return () => { cancelled = true; window.clearTimeout(timer) }
    }
  }, [link, invitationName, invitationNameValid, emailSubject, subjectValid, slackPreview, emailPreview])
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const token = params.get('slack_linked') || params.get('slack_link_ready')
    const legacy = params.has('slack_link_ready')
    const error = params.get('slack_error')
    if (!token && !error) return
    const saved = sessionStorage.getItem(`finops-slack-pending-${clientId}`)
    if (saved) {
      try {
        const restored = JSON.parse(saved) as LinkState
        if (restored.shareUrl && (!token || restored.shareUrl.endsWith(`/${token}`))) {
          setLink(restored)
          setSelectedOption('slack')
          if (token) {
            void (async () => {
              try {
                if (legacy) {
                  const pending = await apiRequest<SlackPending>('/auth/slack/pending')
                  if (pending.shareToken !== token) throw new Error('Slack authorization expired. Try again.')
                  await apiRequest('/auth/slack/confirm', { method: 'POST', body: JSON.stringify({ shareToken: token }) })
                }
                await beginSlackPreview(restored)
              } catch (cause) { setFeedback(describeGatewayError(cause, 'Could not link your Slack account.')) }
            })()
          }
          else setFeedback({
            session_expired: 'Your FinOps session expired during Slack authorization. Sign in again and retry.',
            link_expired: 'The connection link expired. Create a new link before trying Slack again.',
            authorization_failed: 'Slack authorization did not complete. Try Slack again.',
            account_conflict: 'Disconnect the current Slack account before connecting another.',
          }[error || ''] || 'Slack authorization did not complete. Try Slack again.')
        }
      } catch { /* An expired local state is ignored. */ }
    }
    sessionStorage.removeItem(`finops-slack-pending-${clientId}`)
    params.delete('slack_linked')
    params.delete('slack_link_ready')
    params.delete('slack_error')
    history.replaceState(null, '', `${window.location.pathname}${params.size ? `?${params}` : ''}`)
  }, [clientId])
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const sent = params.get('gmail_sent') === '1'
    const error = params.get('gmail_error')
    if (!sent && !error) return
    const saved = sessionStorage.getItem(`finops-gmail-pending-${clientId}`)
    if (saved) {
      try {
        const restored = JSON.parse(saved) as LinkState
        if (restored.shareUrl) {
          setLink(restored)
          setSelectedOption('gmail')
          setFeedback(sent ? 'Invitation sent by email.' : ({
            account_mismatch: 'Use the Google account signed in to FinOps. The invitation was not sent.',
            authorization_failed: 'Google authorization was not completed. The invitation was not sent.',
            link_expired: 'The connection link expired. Create a new link before sending.',
            permission_denied: 'Gmail permission was not granted. The invitation was not sent.',
            send_unconfirmed: 'Could not confirm the send. Check your Sent folder before trying again.',
          }[error || ''] || 'The invitation could not be sent.'))
        }
      } catch { /* Ignore stale browser state. */ }
    }
    sessionStorage.removeItem(`finops-gmail-pending-${clientId}`)
    params.delete('gmail_sent')
    params.delete('gmail_error')
    history.replaceState(null, '', `${window.location.pathname}${params.size ? `?${params}` : ''}`)
  }, [clientId])
  useEffect(() => {
    if (!slackPreview) return
    if ((slackTarget === 'person' && slackRecipient) || (slackTarget === 'channel' && slackChannel)) return
    if (slackSearch.trim().length < 2) { setSlackPeople([]); setSlackChannels([]); return }
    let active = true
    const timer = window.setTimeout(() => {
      if (slackTarget === 'person') {
        void apiRequest<{ people: SlackPerson[] }>(`/auth/slack/people?q=${encodeURIComponent(slackSearch)}`)
          .then((data) => { if (active) setSlackPeople(data.people) })
          .catch(() => { if (active) setFeedback('Could not load Slack people.') })
      } else {
        void apiRequest<{ channels: SlackChannel[] }>(`/auth/slack/channels?q=${encodeURIComponent(slackSearch)}`)
          .then((data) => { if (active) setSlackChannels(data.channels) })
          .catch(() => { if (active) setFeedback('Could not load Slack channels.') })
      }
    }, 250)
    return () => { active = false; window.clearTimeout(timer) }
  }, [slackPreview, slackSearch, slackTarget, slackRecipient, slackChannel])
  useEffect(() => {
    if (!emailPreview) previewObserverRef.current?.disconnect()
  }, [emailPreview])

  const sizeEmailPreview = (frame: HTMLIFrameElement) => {
    previewObserverRef.current?.disconnect()
    const document = frame.contentDocument
    if (!document?.body) return
    const name = document.querySelector<HTMLElement>('[data-invitation-name]')
    if (name) {
      name.contentEditable = 'true'
      name.tabIndex = 0
      name.title = 'Click to edit the name shown to the recipient'
      name.setAttribute('role', 'textbox')
      name.setAttribute('aria-label', 'Name shown to recipient')
      name.style.cssText = 'cursor:text;color:#087f83;background:#e8f7f7;border-bottom:1px solid #168d91;border-radius:2px;padding:1px 2px;outline-offset:3px;box-decoration-break:clone;-webkit-box-decoration-break:clone'
      name.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); name.blur() } })
      name.addEventListener('blur', () => {
        const next = formatName((name.textContent || '').trim())
        if (next !== invitationName) {
          setEmailSubject((current) => current === `Connect QuickBooks for ${invitationName}` ? `Connect QuickBooks for ${next}` : current)
          setInvitationName(next)
          setFeedback(null)
        }
      })
    }
    document.querySelectorAll('a').forEach((anchor) => anchor.addEventListener('click', (event) => event.preventDefault()))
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
    setSelectedOption(null)
    setEmailPreview(null)
    setRecipient('')
    setInvitationName('')
    setEmailSubject('')
    setSlackPreview(null)
    setSlackTarget('person')
    setSlackSearch('')
    setSlackRecipient(null)
    setSlackChannel(null)
    setSlackSent(null)
  }

  const startAuthorization = async (env: QboEnvironment | string) => {
    const currentRequest = ++requestId.current
    setEmailPreview(null)
    setRecipient('')
    setInvitationName('')
    setEmailSubject('')
    setSlackPreview(null)
    setSlackTarget('person')
    setSlackSearch('')
    setSlackRecipient(null)
    setSlackChannel(null)
    setFeedback(null)
    setSelectedOption(null)
    setSlackSent(null)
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
    setSlackSent(null)
    try {
      await navigator.clipboard.writeText(url)
      setFeedback('Link copied to clipboard.')
    } catch {
      setFeedback('Could not copy the link. Use Copy link and allow clipboard access, then try again.')
    }
  }

  const beginSlackPreview = async (current: LinkState) => {
    if (!current.shareUrl || slackBusy) return
    setSlackBusy(true)
    setFeedback(null)
    setSlackSent(null)
    try {
      const token = current.shareUrl.split('/').at(-1)
      const status = await apiRequest<SlackStatus>('/auth/slack/status')
      setSlackStatus(status)
      if (!status.configured) { setFeedback('Slack is not configured yet.'); return }
      if (!status.connected || !status.channelsConnected) {
        const start = await apiRequest<{ authorization_url: string }>('/auth/slack/start', {
          method: 'POST', body: JSON.stringify({ shareToken: token }),
        })
        const authorization = new URL(start.authorization_url)
        if (authorization.protocol !== 'https:' || authorization.hostname !== 'slack.com') throw new Error('Invalid Slack authorization URL')
        sessionStorage.setItem(`finops-slack-pending-${clientId}`, JSON.stringify(current))
        window.location.assign(authorization.href)
        return
      }
      const preview = await apiRequest<SlackPreview>('/auth/slack/preview', {
        method: 'POST', body: JSON.stringify({ shareToken: token, entityName: invitationName || suggestedName }),
      })
      setInvitationName(preview.entityName || invitationName || suggestedName)
      setSlackPreview({ ...preview, entityName: preview.entityName || invitationName || suggestedName })
      setSlackTarget('person')
      setSlackSearch('')
      setSlackRecipient(null)
      setSlackChannel(null)
      setSlackSent(null)
    } catch (error) {
      setFeedback(describeGatewayError(error, 'Could not prepare the Slack invitation.'))
    } finally {
      setSlackBusy(false)
    }
  }

  const sendSlack = async () => {
    if (!slackPreview || slackPreview.entityName !== invitationName || slackBusy || (slackTarget === 'person' ? !slackRecipient : !slackChannel)) return
    setSlackBusy(true)
    setFeedback(null)
    try {
      const result = await apiRequest<{ permalink: string | null }>('/auth/slack/send', {
        method: 'POST', body: JSON.stringify({ nonce: slackPreview.nonce,
          ...(slackTarget === 'person' ? { recipientId: slackRecipient!.id } : { channelId: slackChannel!.id }) }),
      })
      setSlackSent(result.permalink || 'sent')
      setFeedback('Invitation sent in Slack.')
      setSlackPreview(null)
      setSlackSearch('')
      setSlackRecipient(null)
      setSlackChannel(null)
    } catch (error) {
      setFeedback(describeGatewayError(error, 'Slack could not confirm delivery. Check the conversation before retrying.'))
    } finally { setSlackBusy(false) }
  }

  const openEmailPreview = async () => {
    if (!link?.shareUrl || gmailBusy) return
    setGmailBusy(true)
    setFeedback(null)
    setSlackSent(null)
    try {
      const shareToken = link.shareUrl.split('/').at(-1)
      const preview = await apiRequest<EmailPreview>('/auth/google/gmail/preview', {
        method: 'POST', body: JSON.stringify({ shareToken, entityName: invitationName || suggestedName, subject: emailSubject || `Connect QuickBooks for ${invitationName || suggestedName}` }),
      })
      setInvitationName(preview.entityName || invitationName || suggestedName)
      setEmailSubject(preview.subject)
      setEmailPreview({ ...preview, entityName: preview.entityName || invitationName || suggestedName })
    } catch (error) {
      setFeedback(describeGatewayError(error, 'Could not load the email preview.'))
    } finally {
      setGmailBusy(false)
    }
  }

  const sendEmail = async () => {
    if (!link?.shareUrl || !emailPreview || gmailBusy || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.trim())) return
    const editedName = dialogRef.current?.querySelector('iframe')?.contentDocument?.querySelector('[data-invitation-name]')?.textContent
    const nameToSend = formatName((editedName || invitationName).trim())
    const subjectToSend = emailSubject === `Connect QuickBooks for ${emailPreview.entityName}`
      ? `Connect QuickBooks for ${nameToSend}` : emailSubject
    if (!nameToSend || nameToSend.length > 100 || /[\r\n<>_]/.test(nameToSend)
      || !subjectToSend.trim() || subjectToSend.length > 150 || /[\r\n<>]/.test(subjectToSend)) {
      setFeedback('Check the invitation name and subject before sending.')
      return
    }
    setGmailBusy(true)
    setFeedback(null)
    try {
      const result = await apiRequest<{ authorization_url?: string; sent?: boolean }>('/auth/google/gmail/send/start', {
        method: 'POST', body: JSON.stringify({ shareToken: link.shareUrl.split('/').at(-1), recipient: recipient.trim(), entityName: nameToSend, subject: subjectToSend }),
      })
      if (result.sent) {
        setEmailPreview(null)
        setFeedback('Invitation sent by email.')
        return
      }
      if (!result.authorization_url) throw new Error('Google authorization URL is unavailable')
      const authorization = new URL(result.authorization_url)
      if (authorization.protocol !== 'https:' || authorization.hostname !== 'accounts.google.com') throw new Error('Invalid Google authorization URL')
      sessionStorage.setItem(`finops-gmail-pending-${clientId}`, JSON.stringify(link))
      window.location.assign(authorization.href)
    } catch (error) {
      setFeedback(describeGatewayError(error, 'Could not start the email send.'))
      setGmailBusy(false)
    }
  }

  const optionClass = 'icon-first-action connection-option w-full rounded-xl px-2 py-3 text-center text-xs font-medium text-slate-800 transition-colors hover:bg-hq-teal/5 hover:text-hq-teal focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hq-teal disabled:cursor-not-allowed disabled:opacity-50'
  const iconClass = 'h-5 w-5 shrink-0 text-hq-teal'
  const slackBody = slackPreview?.blocks?.find((block) => block.type === 'section' && !block.text?.text.startsWith('<'))?.text?.text
  const slackButton = slackPreview?.blocks?.find((block) => block.type === 'actions')?.elements?.find((element) => element.url)
  const slackExpiry = slackPreview?.blocks?.find((block) => block.type === 'context')?.elements?.[0]?.text
  const previewFeedback = feedback?.endsWith('No message was sent.') || feedback?.endsWith('No email was sent.')
  const neutralFeedback = feedback === 'Slack connection canceled.'
  const successfulFeedback = Boolean(feedback && (previewFeedback || feedback.startsWith('Link copied')
    || feedback.startsWith('QuickBooks opened') || feedback.startsWith('Invitation sent')))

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
        onKeyDown={modalEnterAction}
        aria-modal="true"
        aria-labelledby={titleId}
        onCancel={(event) => event.preventDefault()}
        className={clsx('fixed left-1/2 top-1/2 m-0 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/50 backdrop:backdrop-blur-sm', emailPreview ? 'max-w-2xl' : 'max-w-lg')}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
          <div>
            <h2 ref={titleRef} tabIndex={-1} id={titleId} className="connection-dialog-title text-lg font-semibold text-slate-900 outline-none">{emailPreview ? 'Review email invitation' : slackPreview ? 'Review Slack invitation' : `${mode === 'connect' ? 'Connect' : 'Reconnect'} QuickBooks`}</h2>
            <p className="mt-1 text-sm text-slate-600">{entityName ?? 'This entity'} · {link.environment === 'prod' ? 'Production' : 'Sandbox'}</p>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-hq-teal"><X className="h-5 w-5" aria-hidden="true" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
          {isLoading && <div role="status" className="flex items-center gap-3 text-sm text-slate-700"><LoaderCircle className="h-5 w-5 animate-spin text-hq-teal motion-reduce:animate-none" aria-hidden="true" />Getting your QuickBooks link…</div>}
          {link.error && <div className="space-y-4"><p role="alert" className="text-sm text-rose-700">{link.error}</p><Button type="button" variant="secondary" size="sm" onClick={() => void startAuthorization(link.environment)}>Try again</Button></div>}
          {link.url && !emailPreview && !slackPreview && <>
            <div role="group" aria-label="Connection options" className="grid grid-cols-4 gap-2">
              <a href={link.url} target="_blank" rel="noopener noreferrer" aria-label="Open QuickBooks" onClick={() => { onAuthorizationStarted?.(); setSlackSent(null); setSelectedOption('open'); setFeedback('QuickBooks opened in a new tab.') }} className={clsx(optionClass, selectedOption === 'open' && 'bg-hq-teal/5 text-hq-teal')}><ExternalLink className={iconClass} aria-hidden="true" /><span className="icon-first-label">Open</span></a>
              <button type="button" aria-label="Copy link" disabled={!link.shareUrl} onClick={() => { setSelectedOption('copy'); void copyLink(link.shareUrl!) }} className={clsx(optionClass, selectedOption === 'copy' && 'bg-hq-teal/5 text-hq-teal')}><Copy className={iconClass} aria-hidden="true" /><span className="icon-first-label">Copy</span></button>
              <button type="button" aria-label="Review Slack invitation" disabled={!link.shareUrl || slackBusy} onClick={() => { setSelectedOption('slack'); void beginSlackPreview(link) }} className={clsx(optionClass, selectedOption === 'slack' && 'bg-hq-teal/5 text-hq-teal')}><img src={slackIcon} alt="" className="h-5 w-5 shrink-0" /><span className="icon-first-label">Slack</span></button>
              <button type="button" aria-label="Review Gmail invitation" disabled={!link.shareUrl || gmailBusy} onClick={() => { setSelectedOption('gmail'); void openEmailPreview() }} className={clsx(optionClass, selectedOption === 'gmail' && 'bg-hq-teal/5 text-hq-teal')}><img src={gmailIcon} alt="" className="h-5 w-5 shrink-0" /><span className="icon-first-label">Gmail</span></button>
            </div>
            {link.shareUrl && <p className="mt-4 text-center text-xs text-slate-500">Share link expires in 24 hours</p>}
            {!link.shareUrl && <p role="status" className="mt-3 text-sm text-amber-800">Sharing is unavailable right now. You can still open QuickBooks directly.</p>}
            {feedback && <p role={successfulFeedback || neutralFeedback ? 'status' : 'alert'} className={clsx('mt-4 flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm', successfulFeedback ? 'bg-hq-teal/5 text-hq-teal' : neutralFeedback ? 'bg-slate-100 text-slate-700' : 'bg-rose-50 text-rose-700')}>{successfulFeedback && <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}{feedback}{slackSent && slackSent !== 'sent' && <> <a href={slackSent} target="_blank" rel="noopener noreferrer" className="font-medium underline">View message</a></>}</p>}
          </>}
          {slackPreview && <div className="space-y-4 text-sm">
              <div className="flex items-center gap-2"><span className="font-medium text-slate-600">From</span><span>{slackStatus?.user?.name || slackStatus?.user?.email}</span></div>
              <div role="group" aria-label="Slack destination" className="inline-flex rounded-lg border border-slate-200 p-1">
                {(['person', 'channel'] as const).map((target) => <button key={target} type="button" aria-pressed={slackTarget === target} onClick={() => { setSlackTarget(target); setSlackSearch(''); setSlackRecipient(null); setSlackChannel(null); setFeedback(null) }} className={clsx('rounded-md px-3 py-1.5 font-medium', slackTarget === target ? 'bg-hq-teal text-white' : 'text-slate-600 hover:bg-slate-50')}>{target === 'person' ? 'Person' : 'Channel'}</button>)}
              </div>
              <label htmlFor={`${titleId}-slack-search`} className="block font-medium text-slate-600">{slackTarget === 'person' ? 'To' : 'Channel'}</label>
              <input id={`${titleId}-slack-search`} value={slackSearch} onChange={(event) => { setSlackSearch(event.target.value); setSlackRecipient(null); setSlackChannel(null) }} placeholder={slackTarget === 'person' ? 'Search Slack people' : 'Search your Slack channels'} className="input-base w-full" />
              {slackTarget === 'person' ? (
                slackRecipient ? <p className="text-hq-teal">Selected: {slackRecipient.name} ({slackRecipient.email})</p>
                  : slackSearch.trim().length < 2 ? <p className="text-xs text-slate-500">Type at least two characters to find a person.</p>
                    : <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200">{slackPeople.filter((person) => person.email.toLowerCase() !== slackStatus?.user?.email.toLowerCase()).map((person) => <button key={person.id} type="button" onClick={() => { setSlackRecipient(person); setSlackSearch(person.name); window.setTimeout(() => dialogRef.current?.querySelector<HTMLButtonElement>('[data-modal-primary]')?.focus(), 0) }} className="block w-full border-b border-slate-100 px-3 py-2 text-left hover:bg-slate-50 hover:text-hq-teal">{person.name} <span className="text-slate-500">{person.email}</span></button>)}</div>
              ) : (
                slackChannel ? <p className="flex items-center gap-1 text-hq-teal">Selected: {slackChannel.private ? <LockKeyhole className="h-4 w-4" aria-hidden="true" /> : <Hash className="h-4 w-4" aria-hidden="true" />}{slackChannel.name}</p>
                  : slackSearch.trim().length < 2 ? <p className="text-xs text-slate-500">Type at least two characters to find a channel you belong to.</p>
                    : <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200">{slackChannels.map((channel) => <button key={channel.id} type="button" onClick={() => { setSlackChannel(channel); setSlackSearch(channel.name); window.setTimeout(() => dialogRef.current?.querySelector<HTMLButtonElement>('[data-modal-primary]')?.focus(), 0) }} className="flex w-full items-center gap-2 border-b border-slate-100 px-3 py-2 text-left hover:bg-slate-50 hover:text-hq-teal">{channel.private ? <LockKeyhole className="h-4 w-4 text-slate-500" aria-hidden="true" /> : <Hash className="h-4 w-4 text-slate-500" aria-hidden="true" />}{channel.name}</button>)}</div>
              )}
              <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="mb-4 text-right text-xs text-slate-500">Click the highlighted name to edit it.</p>
                {slackPreview.blocks ? <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 text-slate-800">
                  <p className="text-lg font-bold text-slate-950">Connect QuickBooks for <span key={slackPreview.entityName} contentEditable suppressContentEditableWarning role="textbox" aria-label="Name shown to recipient" tabIndex={0} title="Click to edit the name shown to the recipient" className="min-w-4 cursor-text rounded-sm border-b border-hq-teal bg-hq-teal/10 px-0.5 text-hq-teal outline-offset-2 focus:bg-hq-teal/20" onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } }} onBlur={(event) => { const next = formatName((event.currentTarget.textContent || '').trim()); if (next !== invitationName) { setInvitationName(next); setFeedback(null) } }}>{invitationName}</span></p>
                  <p className="leading-relaxed">{slackBody}</p>
                  <div className="border-t border-slate-200 pt-4"><a href={slackButton?.url || '#'} onClick={(event) => event.preventDefault()} className="inline-flex min-h-9 items-center rounded-md bg-[#007a5a] px-4 py-2 text-sm font-semibold text-white shadow-sm">{typeof slackButton?.text === 'object' ? slackButton.text.text : 'Connect QuickBooks'}</a></div>
                  <p className="text-xs text-slate-500">{typeof slackExpiry === 'string' ? slackExpiry : ''}</p>
                </div> : <><img src={slackIcon} alt="" className="mb-3 h-5 w-5" />
                <p className="text-base font-semibold text-slate-900">Connect QuickBooks for <span key={slackPreview.entityName} contentEditable suppressContentEditableWarning role="textbox" aria-label="Name shown to recipient" tabIndex={0} title="Click to edit the name shown to the recipient" className="min-w-4 cursor-text rounded-sm border-b border-hq-teal bg-hq-teal/10 px-0.5 text-hq-teal outline-offset-2 focus:bg-hq-teal/20" onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } }} onBlur={(event) => { const next = formatName((event.currentTarget.textContent || '').trim()); if (next !== invitationName) { setInvitationName(next); setFeedback(null) } }}>{invitationName}</span></p>
                <div className="mt-4 space-y-4 text-slate-800" style={{ overflowWrap: 'anywhere' }}>{slackPreview.text.split('\n\n').slice(1).map((paragraph, index) => {
                  const link = /^<([^|<>]+)\|([^<>]+)>$/.exec(paragraph)
                  if (link) return <a key={index} href={link[1]} onClick={(event) => event.preventDefault()} className="inline-block font-semibold text-hq-teal underline underline-offset-2">{link[2]}</a>
                  const italic = /^_([^\n]+)_$/.exec(paragraph)
                  return <p key={index} className={italic ? 'text-xs text-slate-500' : 'whitespace-pre-wrap'}>{italic ? <em>{italic[1]}</em> : paragraph}</p>
                })}</div></>}
              </div>
              {feedback && <p role="alert" className="text-rose-700">{feedback}</p>}
          </div>}
          {emailPreview && <div className="space-y-4">
            <div className="grid gap-3 text-sm sm:grid-cols-[5rem_1fr] sm:items-center">
              <span className="font-medium text-slate-600">From</span><span className="break-all px-3.5 text-slate-900">{emailPreview.from}</span>
              <label htmlFor={`${titleId}-recipient`} className="font-medium text-slate-600">To</label>
              <input id={`${titleId}-recipient`} type="email" autoComplete="email" required value={recipient} onChange={(event) => setRecipient(event.target.value)} placeholder="client@example.com" className="input-base w-full" />
              <label htmlFor={`${titleId}-email-subject`} className="font-medium text-slate-600">Subject</label><input id={`${titleId}-email-subject`} value={emailSubject} maxLength={150} onChange={(event) => { setEmailSubject(event.target.value); setFeedback(null) }} className="input-base w-full" />
            </div>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-[#f3f6f8]">
              <p className="px-4 pt-3 text-right text-xs text-slate-500">Click the highlighted name to edit it.</p>
              <iframe title="Email invitation preview" sandbox="allow-same-origin" onLoad={(event) => sizeEmailPreview(event.currentTarget)} srcDoc={`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;overflow:hidden}</style></head><body>${emailPreview.html}</body></html>`} className="block h-px w-full border-0 bg-white" />
            </div>
            {feedback && <p role="alert" className="text-sm text-rose-700">{feedback}</p>}
          </div>}
        </div>
        {emailPreview && <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 bg-white px-6 py-4">
          <Button type="button" variant="secondary" size="sm" className="icon-first-action" aria-label="Back" icon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />} disabled={gmailBusy} onClick={() => { setEmailPreview(null); setFeedback('Gmail invitation draft created. No email was sent.') }}><span className="icon-first-label">Back</span></Button>
          <Button data-modal-primary type="button" variant="primary" size="sm" className="icon-first-action" aria-label={gmailBusy ? 'Continuing with Google' : 'Send'} icon={gmailBusy ? <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />} disabled={gmailBusy || !invitationNameValid || !subjectValid || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.trim())} onClick={() => void sendEmail()}><span className="icon-first-label">{gmailBusy ? 'Continuing with Google…' : 'Send'}</span></Button>
        </div>}
        {slackPreview && <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 bg-white px-6 py-4">
          <Button type="button" variant="secondary" size="sm" className="icon-first-action" aria-label="Back" icon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />} disabled={slackBusy} onClick={() => { setSlackPreview(null); setFeedback('Slack invitation draft created. No message was sent.') }}><span className="icon-first-label">Back</span></Button>
          <Button data-modal-primary type="button" variant="primary" size="sm" className="icon-first-action" aria-label={slackBusy ? 'Sending' : 'Send'} icon={slackBusy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />} disabled={slackBusy || !invitationNameValid || slackPreview.entityName !== invitationName || (slackTarget === 'person' ? !slackRecipient : !slackChannel)} onClick={() => void sendSlack()}><span className="icon-first-label">{slackBusy ? 'Sending…' : 'Send'}</span></Button>
        </div>}
      </dialog>}
    </div>
  )
}
