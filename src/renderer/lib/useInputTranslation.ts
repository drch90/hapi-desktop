import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@hapi/protocol'
import type { DesktopApi } from './api'
import { sessionKey } from './sync'

export function useInputTranslation(
  api: DesktopApi,
  scope: string,
  session: Session | undefined,
  connected: boolean,
) {
  const client = useQueryClient()
  const id = session?.id
  const identity = useMemo(() => ({ active: true, pending: false }), [scope, id])
  const current = useRef(identity)
  current.current = identity
  useEffect(() => {
    identity.active = true
    return () => {
      identity.active = false
    }
  }, [identity])
  const [operation, setOperation] = useState<{
    owner: typeof identity
    pending: boolean
    failed: boolean
    error?: unknown
  }>({ owner: identity, pending: false, failed: false })
  const config = useQuery({
    queryKey: ['input-translation', scope],
    queryFn: () => api.getInputTranslationConfig(),
    enabled: connected && Boolean(id),
    staleTime: 30_000,
    refetchInterval: (query) => (query.state.data?.supported ? 30_000 : false),
    retry: false,
  })
  const explicit = session?.metadata?.translateInput
  const enabled = explicit ?? (config.data ? config.data.available && config.data.defaultEnabled : null)
  const isCurrent = () => identity.active && current.current === identity
  const pending = operation.owner === identity && operation.pending
  const failed = operation.owner === identity && operation.failed
  const canChange =
    connected && Boolean(id) && enabled !== null && (enabled || config.data?.available === true) && !pending

  async function run(work: () => Promise<unknown>) {
    if (!connected || !id || identity.pending) return
    identity.pending = true
    setOperation({ owner: identity, pending: true, failed: false })
    try {
      await work()
      if (isCurrent()) {
        // Values stay server-confirmed. A newer SSE metadata version wins
        // over this read; an old account/session cannot refresh the new one.
        await client.refetchQueries(
          { queryKey: sessionKey(id), exact: true, type: 'active' },
          {
            throwOnError: true,
          },
        )
      }
    } catch (error) {
      if (isCurrent()) setOperation({ owner: identity, pending: false, failed: true, error })
    } finally {
      identity.pending = false
      if (isCurrent()) setOperation((value) => ({ ...value, pending: false }))
    }
  }

  return {
    visible: explicit !== undefined || config.data?.supported === true || config.isError,
    enabled,
    fromDefault: explicit === undefined && enabled !== null && config.data?.supported === true,
    canChange,
    pending,
    failed: failed || config.isError,
    error: failed ? operation.error : config.error,
    toggle: () => {
      if (!canChange || !id) return Promise.resolve()
      return run(() => api.setSessionTranslateInput(id, !enabled))
    },
    refresh: () => run(() => config.refetch({ throwOnError: true })),
  }
}
