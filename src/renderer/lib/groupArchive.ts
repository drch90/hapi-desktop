import { z } from 'zod'
import { isLiveLifecycleState, type SessionSummary } from '@hapi/protocol'
import type { ApiClient } from '@/api/client'

const pendingSchema = z.array(z.string().min(1))
const unsaved = new Map<string, string[]>()
const keyFor = (scope: string, leaderId: string) =>
  `desktop:group-archive:v1:${JSON.stringify([scope, leaderId])}`

export function unconfirmedGroupArchives(scope: string, leaderId: string): Set<string> {
  const key = keyFor(scope, leaderId)
  const fallback = unsaved.get(key)
  if (fallback) return new Set(fallback)
  try {
    return new Set(pendingSchema.parse(JSON.parse(localStorage.getItem(key) ?? '[]')))
  } catch {
    return new Set()
  }
}

function recordPending(scope: string, leaderId: string, id: string, pending: boolean) {
  const key = keyFor(scope, leaderId)
  const ids = unconfirmedGroupArchives(scope, leaderId)
  if (pending) ids.add(id)
  else ids.delete(id)
  const saved = [...ids]
  unsaved.set(key, saved)
  try {
    if (ids.size) localStorage.setItem(key, JSON.stringify(saved))
    else localStorage.removeItem(key)
    unsaved.delete(key)
  } catch {
    // Keep the unresolved request available to every mounted view in this account.
  }
}

export function isGroupSessionArchivable(session: SessionSummary): boolean {
  return session.active || isLiveLifecycleState(session.metadata?.lifecycleState)
}

function isStartingMember(session: SessionSummary, now: number): boolean {
  return !session.active && !session.metadata?.lifecycleState && now - (session.createdAt ?? 0) < 120_000
}

export class GroupArchiveError extends Error {
  constructor(
    public readonly reason: 'members-failed' | 'members-running' | 'refresh-failed' | 'leader-failed',
  ) {
    super(reason)
  }
}

/** Member failure or unknown delivery must never stop the leader that receives their replies. */
export async function dissolveSessionGroup(options: {
  scope: string
  leader: SessionSummary
  members: readonly SessionSummary[]
  api: Pick<ApiClient, 'archiveSession' | 'getSessions'>
  onArchived: (id: string, before: SessionSummary) => Promise<void>
  now?: () => number
}): Promise<void> {
  const { scope, leader, members, api, onArchived } = options
  const pending = unconfirmedGroupArchives(scope, leader.id)
  const archive = async (session: SessionSummary) => {
    recordPending(scope, leader.id, session.id, true)
    await api.archiveSession(session.id)
    recordPending(scope, leader.id, session.id, false)
    await onArchived(session.id, session)
  }
  let failed = false
  for (const member of members) {
    if (!isGroupSessionArchivable(member) && !pending.has(member.id)) continue
    try {
      await archive(member)
    } catch {
      failed = true
    }
  }
  if (failed) throw new GroupArchiveError('members-failed')
  // Persisted, unconfirmed requests can outlive a list projection or ID migration.
  if ([...unconfirmedGroupArchives(scope, leader.id)].some((id) => id !== leader.id)) {
    throw new GroupArchiveError('members-failed')
  }
  let fresh: SessionSummary[]
  try {
    fresh = (await api.getSessions()).sessions
  } catch {
    throw new GroupArchiveError('refresh-failed')
  }
  const now = options.now?.() ?? Date.now()
  if (
    fresh.some(
      (session) =>
        session.id !== leader.id &&
        session.metadata?.groupLeaderId === leader.id &&
        (isGroupSessionArchivable(session) || isStartingMember(session, now)),
    )
  ) {
    throw new GroupArchiveError('members-running')
  }
  const currentLeader = fresh.find((session) => session.id === leader.id) ?? leader
  if (!isGroupSessionArchivable(currentLeader) && !pending.has(leader.id)) return
  try {
    await archive(currentLeader)
  } catch {
    throw new GroupArchiveError('leader-failed')
  }
}
