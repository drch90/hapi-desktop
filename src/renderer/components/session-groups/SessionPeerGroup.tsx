import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Archive, ChevronDown } from 'lucide-react'
import type { SessionSummary } from '@hapi/protocol'
import { summarizeGroupMembers } from '@/lib/sessionGroups'
import { SessionListRow, type SessionListRowActions } from './SessionListRow'
import { isGroupSessionArchivable, unconfirmedGroupArchives } from '../../lib/groupArchive'
import './session-groups.css'

export function SessionPeerGroup(props: {
  leader: SessionSummary
  members: SessionSummary[]
  allMembers: SessionSummary[]
  activeId: string | null
  unreadIds: ReadonlySet<string>
  actions: SessionListRowActions
  filtering: boolean
  locateTarget: string | null
  scope: string
  connected: boolean
  onDissolve: (leader: SessionSummary) => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const [collapsed, setCollapsed] = useState(false)
  const locatingMember = props.members.some((member) => member.id === props.locateTarget)
  useEffect(() => {
    if (locatingMember) setCollapsed(false)
  }, [locatingMember])
  const expanded = !collapsed || props.filtering || locatingMember
  const status = summarizeGroupMembers(props.allMembers, (session) => props.unreadIds.has(session.id))
  const canDissolve =
    [props.leader, ...props.allMembers].some(isGroupSessionArchivable) ||
    unconfirmedGroupArchives(props.scope, props.leader.id).size > 0
  const row = (session: SessionSummary) => (
    <SessionListRow
      key={session.id}
      session={session}
      selected={props.activeId === session.id}
      unread={props.unreadIds.has(session.id)}
      actions={props.actions}
    />
  )
  // Match the shared two-level layout: cyclic or nested leaders remain ordinary rows.
  if (props.leader.metadata?.groupLeaderId || !props.allMembers.length) return row(props.leader)
  return (
    <div className="session-peer-group" data-group-leader={props.leader.id}>
      {row(props.leader)}
      <div className="session-peer-heading">
        <button
          type="button"
          className="session-peer-toggle"
          aria-label={t(expanded ? 'Collapse session group' : 'Expand session group')}
          aria-expanded={expanded}
          aria-controls={id}
          disabled={props.filtering || !props.members.length}
          onClick={() => setCollapsed(!collapsed)}
        >
          <ChevronDown size={13} className={expanded ? '' : 'collapsed'} aria-hidden="true" />
          <span>{t('Group members ({{count}})', { count: props.allMembers.length })}</span>
        </button>
        {canDissolve && (
          <button
            type="button"
            className="icon-button"
            aria-label={t('Dissolve session group')}
            title={t('Dissolve session group')}
            disabled={!props.connected}
            onClick={() => props.onDissolve(props.leader)}
          >
            <Archive size={14} />
          </button>
        )}
      </div>
      <p className="session-peer-status">
        {t('Group activity: {{working}} working, {{waiting}} waiting, {{unread}} unread', status)}
      </p>
      <div id={id} className="session-peer-members" hidden={!expanded}>
        {props.members.map(row)}
      </div>
    </div>
  )
}
