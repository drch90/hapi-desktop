import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toSessionSummary, type SessionSummary } from '@hapi/protocol'
import { fixtureSession } from './fake-server'
import {
  selectSessionList,
  listedGroupSessions,
  findSessionListLocation,
} from '../src/renderer/lib/sessionList'
import { dissolveSessionGroup, unconfirmedGroupArchives } from '../src/renderer/lib/groupArchive'

function row(
  id: string,
  leaderId?: string,
  active = true,
): SessionSummary & { metadata: NonNullable<SessionSummary['metadata']> } {
  const session = fixtureSession(id, id, 'codex', active)
  const metadata = { path: '/workspace', host: 'runner', name: id, machineId: 'm', groupLeaderId: leaderId }
  session.metadata = metadata
  return { ...toSessionSummary(session), metadata }
}

const listOptions = { machines: [], search: '', machine: '', unreadOnly: false, lastSeen: {}, scope: 'alice' }
beforeEach(() => localStorage.clear())

describe('desktop session groups', () => {
  it('keeps a working member with its idle leader and preserves individually pinned members', () => {
    const leader = row('leader')
    const working = { ...row('worker', 'leader'), thinking: true }
    const pinned = { ...row('pinned', 'leader'), globalPinned: true }
    const sections = selectSessionList({ ...listOptions, sessions: [leader, working, pinned] })
    expect(sections.map((section) => section.key)).toEqual(['global-pinned', 'thinking'])
    expect(sections[1].groups[0][1].sessions.map((session) => session.id)).toEqual(['leader'])
    expect(sections[1].groups[0][1].membersByLeader.get('leader')).toEqual([working])
    expect(
      sections
        .flatMap((section) => section.groups.flatMap(([, group]) => listedGroupSessions(group)))
        .map((session) => session.id),
    ).toEqual(['pinned', 'leader', 'worker'])
    expect(findSessionListLocation(sections, 'worker')).toEqual({ section: 'thinking', key: 'thinking' })
  })

  it('keeps the leader as context when search, unread or machine filters match a member', () => {
    const leader = { ...row('leader'), updatedAt: 10 }
    const member = {
      ...row('matching-member', 'leader'),
      updatedAt: 20,
      metadata: { ...row('matching-member', 'leader').metadata, machineId: 'other' },
    }
    for (const filters of [
      { search: 'matching-member' },
      { machine: 'other' },
      { unreadOnly: true, lastSeen: { 'alice:leader': 10 } },
    ]) {
      const sections = selectSessionList({ ...listOptions, sessions: [leader, member], ...filters })
      const group = sections[0].groups[0][1]
      expect(group.sessions.map((session) => session.id)).toEqual(['leader'])
      expect(group.membersByLeader.get('leader')).toEqual([member])
    }
  })

  it('leaves orphaned and cyclic group references visible and locates archived members under their leader', () => {
    const orphan = row('orphan', 'missing')
    const a = row('a', 'b')
    const b = row('b', 'a')
    const sections = selectSessionList({ ...listOptions, sessions: [orphan, a, b] })
    expect(sections[0].groups[0][1].sessions).toHaveLength(3)
    const history = selectSessionList({
      ...listOptions,
      sessions: [row('leader', undefined, false), row('member', 'leader', false)],
    })
    expect(findSessionListLocation(history, 'member')).toEqual({
      section: 'history',
      key: 'history:m:/workspace',
    })
  })
})

describe('dissolving a session group', () => {
  function fixture() {
    const leader = row('leader')
    const first = row('first', 'leader')
    const second = { ...row('second', 'leader'), globalPinned: true }
    const sessions = [leader, first, second]
    const archiveSession = vi.fn(async (id: string) => {
      const session = sessions.find((item) => item.id === id)
      if (session) {
        session.active = false
        session.metadata = { ...session.metadata, lifecycleState: 'archived' }
      }
    })
    const getSessions = vi.fn(async () => ({ sessions }))
    return {
      scope: 'hub:alice',
      leader,
      members: [first, second],
      api: { archiveSession, getSessions },
      onArchived: vi.fn(async () => {}),
      sessions,
    }
  }

  it('archives all members before refreshing the group and stopping its leader', async () => {
    const options = fixture()
    await dissolveSessionGroup(options)
    expect(options.api.archiveSession.mock.calls).toEqual([['first'], ['second'], ['leader']])
    expect(options.api.getSessions).toHaveBeenCalledOnce()
    expect(options.onArchived.mock.calls).toHaveLength(3)
    expect(unconfirmedGroupArchives(options.scope, 'leader').size).toBe(0)
  })

  it('retains an unconfirmed member even when a refresh reports it archived, then retries it before the leader', async () => {
    const options = fixture()
    options.api.archiveSession.mockImplementationOnce(async () => {
      options.members[0].active = false
      options.members[0].metadata = { ...options.members[0].metadata, lifecycleState: 'archived' }
      throw new Error('lost confirmation')
    })
    await expect(dissolveSessionGroup(options)).rejects.toMatchObject({ reason: 'members-failed' })
    expect(options.leader.active).toBe(true)
    expect([...unconfirmedGroupArchives(options.scope, 'leader')]).toEqual(['first'])
    expect(unconfirmedGroupArchives('hub:bob', 'leader').size).toBe(0)
    await dissolveSessionGroup(options)
    expect(options.api.archiveSession.mock.calls.map(([id]) => id)).toEqual([
      'first',
      'second',
      'first',
      'leader',
    ])
  })

  it.each(['new', 'starting', 'reopened'] as const)(
    'keeps the leader when a %s member appears after confirmation',
    async (kind) => {
      const options = fixture()
      options.api.getSessions.mockImplementationOnce(async () => {
        const member = row(kind, 'leader', kind !== 'starting')
        member.createdAt = Date.now()
        return { sessions: [options.leader, member] }
      })
      await expect(dissolveSessionGroup(options)).rejects.toMatchObject({ reason: 'members-running' })
      expect(options.leader.active).toBe(true)
    },
  )

  it('keeps the leader when the final list check fails', async () => {
    const options = fixture()
    options.api.getSessions.mockRejectedValueOnce(new Error('offline'))
    await expect(dissolveSessionGroup(options)).rejects.toMatchObject({ reason: 'refresh-failed' })
    expect(options.leader.active).toBe(true)
  })
})
