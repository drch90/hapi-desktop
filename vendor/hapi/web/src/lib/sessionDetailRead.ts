import { replaceEqualDeep, type QueryClient } from '@tanstack/react-query'
import { mergeReadState } from '@hapi/protocol'
import type { Session, SessionPatch } from '@/types/api'
import { applySessionDetailPatch, toVersionedSessionPatch } from '@/lib/sessionPatch'

// A fetch may begin with no detail cache, or with exactly the value a later
// expiry reaffirms. Observe the wire event, not a change of cache identity.
const keys = ['active', 'activeAt', 'thinking', 'thinkingAt', 'activeTurnStartedAt',
    'backgroundTaskCount', 'backgroundTasks', 'derivedToolWork'] as const
type LivePatch = Partial<Pick<Session, typeof keys[number]>>
type Observations = Map<typeof keys[number], { at?: number; fields: LivePatch }>
type Observer = (patch: SessionPatch | Session) => void
const pending = new WeakMap<QueryClient, Map<string, Set<Observer>>>()

// A cold query cannot apply a partial payload to a missing Session. Retain
// only the newest value per field until its first complete snapshot arrives.
function retainVersionedFields(target: SessionPatch, incoming: SessionPatch | Session): void {
    const patch = 'id' in incoming ? toVersionedSessionPatch(incoming) : incoming
    const retain = <K extends 'metadata' | 'agentState' | 'todos' | 'teamState'>(key: K) => {
        const value = patch[key]
        const previous = target[key]
        if (value !== undefined && (previous === undefined || value.version > previous.version)) {
            target[key] = value
        }
    }
    retain('metadata')
    retain('agentState')
    retain('todos')
    retain('teamState')
    for (const key of ['updatedAt', 'lastUserMessageAt', 'contentRevision'] as const) {
        const value = patch[key]
        if (value !== undefined) target[key] = Math.max(target[key] ?? value, value)
    }
    target.readState = mergeReadState(target.readState, patch.readState)
}

function reconcileLiveness(snapshot: Session, seen: Observations): Session {
    if (!seen.size) return snapshot
    const session = { ...snapshot }
    for (const [key, { at, fields }] of seen) {
        // A presence clock does not order queued turns or derived work.
        // Equal-clock conflicts already triggered verification; prefer that
        // snapshot if replay repeats, with the existing stop-wins exception.
        if (at !== undefined && at > snapshot.activeAt) Object.assign(session, fields)
        else if (at === snapshot.activeAt && key === 'active' && fields.active === false) session.active = false
    }
    // Work updates cannot reopen an expired session without a fresh connect.
    if (!session.active && !snapshot.active) return { ...snapshot, activeAt: session.activeAt }
    if (!session.active) {
        session.thinking = false
        session.activeTurnStartedAt = null
        session.backgroundTaskCount = 0
        session.backgroundTasks = []
        session.derivedToolWork = false
    }
    return session
}

export function observeSessionDetail(client: QueryClient, id: string, patch: SessionPatch | Session): void {
    pending.get(client)?.get(id)?.forEach(observe => observe(patch))
}

export async function readSessionWithLiveUpdates<T extends { session: Session }>(client: QueryClient, id: string, read: () => Promise<T>): Promise<T> {
    const sessions = pending.get(client) ?? new Map<string, Set<Observer>>()
    pending.set(client, sessions)
    const observers = sessions.get(id) ?? new Set<Observer>()
    sessions.set(id, observers)
    // Bounded to one observation per field, even across a very slow request.
    const seen: Observations = new Map()
    const versioned: SessionPatch = {}
    const observe: Observer = patch => {
        retainVersionedFields(versioned, patch)
        const live: LivePatch = patch
        for (const key of keys) {
            const value = live[key]
            if (value === undefined) continue
            const at = patch.activeAt
            const previous = seen.get(key)?.at
            if (at !== undefined && previous !== undefined && at < previous) continue
            seen.set(key, { at, fields: { [key]: value } })
        }
    }
    observers.add(observe)
    try {
        let result = await read()
        // Verify any ambiguous activity field once. SSE decoding creates new
        // array identities, so equal task contents are not a conflict.
        const conflict = [...seen].some(([key, observation]) =>
            (observation.at === undefined || observation.at === result.session.activeAt)
            && replaceEqualDeep(result.session[key], observation.fields[key]) !== result.session[key])
        if (conflict) {
            seen.clear()
            result = await read()
        }
        const session = reconcileLiveness(result.session, seen)
        // Versioned fields remain valid across verification and use their own
        // watermarks, independently of presence or detail-cache availability.
        return { ...result, session: applySessionDetailPatch(session, versioned) ?? session }
    } finally {
        observers.delete(observe)
        if (!observers.size) sessions.delete(id)
    }
}
