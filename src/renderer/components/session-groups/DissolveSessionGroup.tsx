import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SessionSummary } from '@hapi/protocol'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { getSessionTitle } from '@/lib/sessionTitle'
import { createApi } from '../../lib/api'
import { queries, sessionsKey } from '../../lib/sync'
import {
  dissolveSessionGroup,
  GroupArchiveError,
  isGroupSessionArchivable,
  unconfirmedGroupArchives,
} from '../../lib/groupArchive'

const failureLabels = {
  'members-failed': 'Some members could not be archived. The leader was kept running. Retry to confirm them.',
  'members-running':
    'The group has new or running members. Review the group and retry; the leader was kept running.',
  'refresh-failed': 'Could not check the remaining members. The leader was kept running. Refresh and retry.',
  'leader-failed': 'Members were archived, but the leader could not be confirmed. Retry to check it.',
}

export function DissolveSessionGroup(props: {
  leader: SessionSummary
  members: SessionSummary[]
  scope: string
  connected: boolean
  onArchived: (id: string, session: SessionSummary) => Promise<void>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const api = useMemo(() => createApi(props.scope), [props.scope])
  const [busy, setBusy] = useState(false)
  const locked = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const pending = unconfirmedGroupArchives(props.scope, props.leader.id)
  const targets = [...props.members, props.leader].filter(
    (session) => isGroupSessionArchivable(session) || pending.has(session.id),
  )
  return (
    <ConfirmDialog
      isOpen
      onClose={() => {
        if (!locked.current) props.onClose()
      }}
      title={t('Dissolve session group')}
      description={t(
        'Archive all {{count}} active sessions in “{{name}}”, including members hidden by filters? This stops their agents, keeps their history and does not delete worktree files.',
        {
          count: targets.length,
          name: getSessionTitle(props.leader),
        },
      )}
      confirmLabel={t('Archive group')}
      confirmingLabel={t('Working…')}
      destructive
      isPending={busy || !props.connected}
      onConfirm={async () => {
        if (locked.current || !props.connected) return
        locked.current = true
        setBusy(true)
        try {
          await dissolveSessionGroup({
            ...props,
            api,
            onArchived: async (id, before) => {
              if (mounted.current) await props.onArchived(id, before)
            },
          })
        } catch (error) {
          throw new Error(
            t(
              error instanceof GroupArchiveError
                ? failureLabels[error.reason]
                : 'The request failed. Refresh and try again.',
            ),
          )
        } finally {
          locked.current = false
          if (mounted.current) {
            setBusy(false)
            void queries.invalidateQueries({ queryKey: sessionsKey })
          }
        }
      }}
    />
  )
}
