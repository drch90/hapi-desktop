import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionSchema, SyncEventSchema, type Session } from '@hapi/protocol/schemas'
import { toSessionSummary } from '@hapi/protocol'
import { applyDesktopEvent, queries, resetCaches, sessionKey, sessionsKey } from '../src/renderer/lib/sync'
import { sessionSectionKey } from '../src/renderer/lib/sessionList'
import { fixtureSession } from './fake-server'
import { readSessionDetail } from '../src/renderer/lib/sessionRead'

afterEach(() => resetCaches())

describe('v0.36.7 session updates', () => {
  it('accepts derived tool work without relaxing unknown-field validation', () => {
    const event = { type: 'session-updated', sessionId: 'work', data: { derivedToolWork: true } }
    expect(SyncEventSchema.safeParse(event).success).toBe(true)
    expect(SyncEventSchema.safeParse({ ...event, data: { derivedToolWork: 'yes' } }).success).toBe(false)
    expect(SyncEventSchema.safeParse({ ...event, data: { unexpectedWorkFlag: true } }).success).toBe(false)
  })

  it('keeps multi-job heartbeats in a versioned update and rejects invalid timestamps', () => {
    const job = {
      key: 'build',
      label: 'Build',
      status: 'running',
      startedAt: 1,
      updatedAt: 2,
      heartbeatAt: 2,
      latestRunningHeartbeatAt: 3,
    }
    const event = {
      type: 'session-updated',
      sessionId: 'work',
      data: { attachedJob: { version: 3, value: job } },
    }
    expect(SyncEventSchema.safeParse(event).success).toBe(true)
    expect(
      SyncEventSchema.safeParse({
        ...event,
        data: { attachedJob: { version: 3, value: { ...job, latestRunningHeartbeatAt: '3' } } },
      }).success,
    ).toBe(false)
  })

  it('moves autonomous work into In progress and preserves translation metadata', () => {
    const session = fixtureSession('work', 'Work', 'codex')
    queries.setQueryData(sessionKey(session.id), session)
    queries.setQueryData(sessionsKey, [toSessionSummary(session)])
    const event = SyncEventSchema.parse({
      type: 'session-updated',
      sessionId: session.id,
      data: {
        derivedToolWork: true,
        metadata: { version: 2, value: { ...session.metadata, translateInput: true } },
      },
    })
    applyDesktopEvent({ type: 'sync', event, replay: false })
    const detail = SessionSchema.parse(queries.getQueryData(sessionKey(session.id)))
    expect(detail).toMatchObject({ derivedToolWork: true, metadata: { translateInput: true } })
    expect(sessionSectionKey(toSessionSummary(detail))).toBe('thinking')
    expect(queries.getQueryData(sessionsKey)).toMatchObject([{ derivedToolWork: true }])
  })
})

function emit(id: string, data: unknown) {
  applyDesktopEvent({
    type: 'sync',
    event: SyncEventSchema.parse({ type: 'session-updated', sessionId: id, data }),
    replay: false,
  })
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {
    throw new Error('Deferred not initialized')
  }
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

describe('session reads during live updates', () => {
  it('keeps the highest versioned updates during the first detail read', async () => {
    const old = { ...fixtureSession('cold', 'Old', 'codex'), activeAt: 10 }
    queries.setQueryData(sessionsKey, [toSessionSummary(old)])
    const pending = deferred<{ session: Session }>()
    const getSession = vi.fn(() => pending.promise)
    const read = queries.fetchQuery({
      queryKey: sessionKey(old.id),
      queryFn: ({ signal }) => readSessionDetail(queries, { getSession }, old.id, signal),
    })
    emit(old.id, {
      metadata: { version: 3, value: { ...old.metadata, name: 'New', translateInput: true } },
      contentRevision: 4,
      readState: { version: 3, readRevision: 4, manualUnread: true },
    })
    emit(old.id, {
      metadata: { version: 2, value: old.metadata },
      agentState: { version: 2, value: { requests: {} } },
      contentRevision: 2,
      readState: { version: 2, readRevision: 2, manualUnread: false },
    })
    expect(queries.getQueryData(sessionsKey)).toMatchObject([{ metadataVersion: 3 }])
    pending.resolve({ session: old })
    await expect(read).resolves.toMatchObject({
      metadataVersion: 3,
      metadata: { name: 'New', translateInput: true },
      agentStateVersion: 2,
      contentRevision: 4,
      readState: { version: 3, readRevision: 4, manualUnread: true },
    })
    expect(getSession).toHaveBeenCalledTimes(1)
  })

  it('keeps a newer stop and metadata instead of restoring the old REST snapshot', async () => {
    const old = { ...fixtureSession('race', 'Old', 'codex'), activeAt: 10, thinking: true }
    queries.setQueryData(sessionKey(old.id), old)
    const pending = deferred<{ session: Session }>()
    const read = queries.fetchQuery({
      queryKey: sessionKey(old.id),
      staleTime: 0,
      queryFn: ({ signal }) =>
        readSessionDetail(queries, { getSession: () => pending.promise }, old.id, signal),
    })
    emit(old.id, {
      active: false,
      activeAt: 20,
      thinking: false,
      derivedToolWork: false,
      metadata: { version: 2, value: { ...old.metadata, name: 'New', translateInput: true } },
      agentState: { version: 2, value: { requests: {} } },
      todos: { version: 2, value: [] },
      teamState: { version: 2, value: null },
    })
    pending.resolve({ session: old })
    await expect(read).resolves.toMatchObject({
      active: false,
      activeAt: 20,
      thinking: false,
      derivedToolWork: false,
      metadataVersion: 2,
      metadata: { name: 'New', translateInput: true },
      agentStateVersion: 2,
      todosUpdatedAt: 2,
      teamStateUpdatedAt: 2,
    })
  })

  it('keeps cold-read versioned changes across liveness verification and an older full replay', async () => {
    const old = { ...fixtureSession('verify', 'Old', 'codex'), activeAt: 10 }
    const pending = deferred<{ session: Session }>()
    const verified = { ...old, derivedToolWork: true }
    const getSession = vi
      .fn()
      .mockImplementationOnce(() => pending.promise)
      .mockImplementationOnce(async () => {
        emit(old.id, verified)
        return { session: verified }
      })
    const read = readSessionDetail(queries, { getSession }, old.id)
    emit(old.id, {
      derivedToolWork: true,
      metadata: { version: 3, value: { ...old.metadata, name: 'New', translateInput: true } },
      agentState: { version: 3, value: { requests: {} } },
      todos: { version: 3, value: [] },
      teamState: { version: 3, value: null },
    })
    pending.resolve({ session: old })
    await expect(read).resolves.toMatchObject({
      derivedToolWork: true,
      metadataVersion: 3,
      metadata: { name: 'New', translateInput: true },
      agentStateVersion: 3,
      todos: [],
      todosUpdatedAt: 3,
      teamState: undefined,
      teamStateUpdatedAt: 3,
    })
    expect(getSession).toHaveBeenCalledTimes(2)
  })

  it.each([false, true])(
    'keeps a newer queued turn over equal-clock heartbeats (repeated=%s)',
    async (repeated) => {
      const fresh = {
        ...fixtureSession('queued', 'Queued', 'codex'),
        activeAt: 10,
        updatedAt: 12,
        thinking: true,
        thinkingAt: 12,
        activeTurnStartedAt: 12,
      }
      const heartbeat = { active: true, activeAt: 10, thinking: false, activeTurnStartedAt: null }
      const pending = deferred<{ session: Session }>()
      const getSession = vi
        .fn()
        .mockImplementationOnce(() => pending.promise)
        .mockImplementationOnce(async () => {
          if (repeated) emit(fresh.id, heartbeat)
          return { session: fresh }
        })
      const read = queries.fetchQuery({
        queryKey: sessionKey(fresh.id),
        queryFn: ({ signal }) => readSessionDetail(queries, { getSession }, fresh.id, signal),
      })
      emit(fresh.id, heartbeat)
      pending.resolve({ session: fresh })
      await expect(read).resolves.toMatchObject({ active: true, thinking: true, activeTurnStartedAt: 12 })
      expect(getSession).toHaveBeenCalledTimes(2)
    },
  )

  it('still prefers a repeated equal-clock stop during verification', async () => {
    const active = { ...fixtureSession('stopping', 'Stopping', 'codex'), activeAt: 10, thinking: true }
    const getSession = vi.fn(async () => {
      emit(active.id, { active: false, activeAt: 10, thinking: false, activeTurnStartedAt: null })
      return { session: active }
    })
    await expect(readSessionDetail(queries, { getSession }, active.id)).resolves.toMatchObject({
      active: false,
      thinking: false,
      activeTurnStartedAt: null,
    })
    expect(getSession).toHaveBeenCalledTimes(2)
  })

  it('does not verify an identical background task snapshot only because it was decoded again', async () => {
    const session = {
      ...fixtureSession('tasks', 'Tasks', 'codex'),
      backgroundTaskCount: 1,
      backgroundTasks: [{ id: 'build', type: 'shell', description: 'Build' }],
    }
    const getSession = vi.fn(async () => {
      emit(session.id, structuredClone(session))
      return { session }
    })
    await expect(readSessionDetail(queries, { getSession }, session.id)).resolves.toMatchObject({
      backgroundTaskCount: 1,
      backgroundTasks: session.backgroundTasks,
    })
    expect(getSession).toHaveBeenCalledTimes(1)
  })

  it.each([true, false])('verifies equal-clock expiry even when cached active=%s', async (cachedActive) => {
    const old = { ...fixtureSession('expiry', 'Expiry', 'codex'), activeAt: 10, thinking: true }
    const stopped = { ...old, active: false, thinking: false, activeTurnStartedAt: null }
    queries.setQueryData(sessionKey(old.id), { ...old, active: cachedActive })
    const pending = deferred<{ session: Session }>()
    const getSession = vi
      .fn()
      .mockImplementationOnce(() => pending.promise)
      .mockResolvedValue({ session: stopped })
    const read = readSessionDetail(queries, { getSession }, old.id)
    emit(old.id, { active: false, activeAt: 10, thinking: false, activeTurnStartedAt: null })
    pending.resolve({ session: old })
    await expect(read).resolves.toMatchObject({ active: false, thinking: false, activeTurnStartedAt: null })
    expect(getSession).toHaveBeenCalledTimes(2)
  })

  it('verifies unclocked work once and does not reopen a stopped turn from replay', async () => {
    const stopped = fixtureSession('stopped', 'Stopped', 'codex', false)
    const getSession = vi.fn(async () => {
      emit(stopped.id, { thinking: true, derivedToolWork: true })
      return { session: stopped }
    })
    await expect(readSessionDetail(queries, { getSession }, stopped.id)).resolves.toMatchObject({
      active: false,
      thinking: false,
    })
    expect(getSession).toHaveBeenCalledTimes(2)
  })

  it('allows an authoritative newer REST snapshot to supersede older live observations', async () => {
    const fresh = { ...fixtureSession('fresh', 'Newest', 'codex'), activeAt: 50, metadataVersion: 5 }
    const getSession = vi.fn(async () => {
      emit(fresh.id, { active: false, activeAt: 20, thinking: false, metadata: { version: 2, value: null } })
      return { session: fresh }
    })
    await expect(readSessionDetail(queries, { getSession }, fresh.id)).resolves.toMatchObject({
      active: true,
      metadataVersion: 5,
      metadata: { name: 'Newest' },
    })
    expect(getSession).toHaveBeenCalledTimes(1)
  })

  it('abandons a cancelled account read before attempting a verification request', async () => {
    const session = fixtureSession('cancelled', 'Cancelled', 'codex')
    const pending = deferred<{ session: Session }>()
    const getSession = vi.fn(() => pending.promise)
    const controller = new AbortController()
    const read = readSessionDetail(queries, { getSession }, session.id, controller.signal)
    emit(session.id, { derivedToolWork: true })
    controller.abort()
    pending.resolve({ session })
    await expect(read).rejects.toMatchObject({ name: 'AbortError' })
    expect(getSession).toHaveBeenCalledTimes(1)
  })
})
