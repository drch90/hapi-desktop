import { useTranslation } from 'react-i18next'
import { CheckCircle2, Pin } from 'lucide-react'
import { getFlavorLabel, type SessionSummary } from '@hapi/protocol'
import { AgentFlavorIcon } from '@/components/AgentFlavorIcon'
import { Badge } from '@/components/ui/badge'
import { getSessionTitle } from '@/lib/sessionTitle'
import { hasForegroundWork } from '../../lib/sessionActivity'
import { SessionScheduledIndicator } from '../SessionScheduledIndicator'
import { SessionActivityTime } from '../SessionActivityTime'

export type SessionListRowActions = {
  open: (id: string) => void
  keepOpen: (id: string) => void
  menu: (id: string, point: { x: number; y: number }) => void
}

export function SessionListRow({
  session: row,
  selected,
  unread,
  actions,
}: {
  session: SessionSummary
  selected: boolean
  unread: boolean
  actions: SessionListRowActions
}) {
  const { t } = useTranslation()
  const foregroundWork = hasForegroundWork(row)
  let status = 'history'
  let label = 'History'
  if (row.active) {
    if (row.pendingRequestsCount) {
      status = 'pending'
      label = 'Pending'
    } else if (foregroundWork) {
      status = 'thinking'
      label = 'Thinking'
    } else if (row.backgroundTaskCount) {
      status = 'background'
      label = 'Running in background'
    } else {
      status = 'ready'
      label = 'Ready'
    }
  }
  return (
    <button
      data-testid={`session-${row.id}`}
      data-session-id={row.id}
      data-status={status}
      title={row.metadata?.path}
      className={`session-row ${selected ? 'selected' : ''} ${unread ? 'unread' : ''}`}
      onClick={() => actions.open(row.id)}
      onDoubleClick={() => actions.keepOpen(row.id)}
      onContextMenu={(event) => {
        event.preventDefault()
        actions.menu(row.id, { x: event.clientX, y: event.clientY })
      }}
      onKeyDown={(event) => {
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
          event.preventDefault()
          const rect = event.currentTarget.getBoundingClientRect()
          actions.menu(row.id, { x: rect.left + 20, y: rect.bottom })
        }
      }}
    >
      {status === 'ready' ? (
        <CheckCircle2 size={14} className="session-ready-icon" aria-hidden="true" />
      ) : (
        <span
          className={`status-dot ${row.pendingRequestsCount ? 'pending' : foregroundWork ? 'thinking' : row.active ? 'online' : ''}`}
        />
      )}
      <span className="session-copy">
        <span className="session-heading">
          <span className="session-name">
            {(row.pinned || row.globalPinned) && (
              <Pin
                size={12}
                className="session-pin"
                aria-label={t(row.globalPinned ? 'Global pins' : 'Project pins')}
              />
            )}
            {getSessionTitle(row)}
          </span>
          <SessionScheduledIndicator
            count={row.futureScheduledMessageCount}
            nextScheduledAt={row.nextScheduledAt}
          />
          {row.active && <SessionActivityTime updatedAt={row.updatedAt} />}
        </span>
        <small className="session-summary">
          <span
            className="session-agent"
            role="img"
            aria-label={getFlavorLabel(row.metadata?.flavor)}
            title={getFlavorLabel(row.metadata?.flavor)}
          >
            <AgentFlavorIcon flavor={row.metadata?.flavor} className="session-agent-icon" />
          </span>
          <strong className="session-status">{t(label)}</strong>
        </small>
      </span>
      {row.pendingRequestsCount > 0 && <span className="count">{row.pendingRequestsCount}</span>}
      {unread && <Badge className="session-unread-badge">{t('New activity')}</Badge>}
    </button>
  )
}
