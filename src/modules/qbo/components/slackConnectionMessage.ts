import { QUICKBOOKS_CONNECTION_INSTRUCTION } from './connectionInvitationCopy'

export function slackConnectionMessage(shareUrl: string) {
  return `Connect QuickBooks to HeadQuarters\n\n${QUICKBOOKS_CONNECTION_INSTRUCTION}\n${shareUrl}\n\nThis link expires in 24 hours.`
}
