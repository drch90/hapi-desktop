import type { QueryClient } from '@tanstack/react-query'
import { SessionSchema, type Session } from '@hapi/protocol/schemas'
import type { ApiClient } from '@/api/client'
import { readSessionWithLiveUpdates } from '@/lib/sessionDetailRead'
import { applySessionDetailPatch, toVersionedSessionPatch } from '@/lib/sessionPatch'
import { sessionKey } from './sync'

/** A REST snapshot must not undo newer events received while it was in flight. */
export async function readSessionDetail(
  client: QueryClient,
  api: Pick<ApiClient, 'getSession'>,
  id: string,
  signal?: AbortSignal,
): Promise<Session> {
  const result = await readSessionWithLiveUpdates(client, id, async () => {
    signal?.throwIfAborted()
    const response = await api.getSession(id)
    signal?.throwIfAborted()
    return { session: SessionSchema.parse(response.session) }
  })
  signal?.throwIfAborted()
  const current = client.getQueryData<Session>(sessionKey(id))
  if (!current) return result.session
  // Also retain cache updates from before this request; the shared reader
  // covers incoming events even when no detail cache existed at its start.
  return applySessionDetailPatch(result.session, toVersionedSessionPatch(current)) ?? result.session
}
