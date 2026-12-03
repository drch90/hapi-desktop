import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SendMessageRequestSchema } from '@hapi/protocol'
import { ApiClient } from '@/api/client'
import { loadAttempt, storeAttempt } from '../src/renderer/lib/outbox'

let settings: unknown
let settingsStatus: number
let settingsReads: number
let failSettings: boolean
const sends: unknown[] = []

beforeEach(() => {
  localStorage.clear()
  settings = { followUpDefault: 'steer' }
  settingsStatus = 200
  settingsReads = 0
  failSettings = false
  sends.length = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).endsWith('/hub-settings')) {
        settingsReads++
        if (failSettings) throw new Error('Network unavailable')
        return Response.json(settings, { status: settingsStatus })
      }
      if (init?.method === 'POST' && typeof init.body === 'string') sends.push(JSON.parse(init.body))
      return Response.json({ ok: true })
    }),
  )
})
afterEach(() => vi.unstubAllGlobals())

describe('Hub follow-up preference negotiation', () => {
  it('follows an advertised preference while keeping explicit sends and schedules independent', async () => {
    const client = new ApiClient('')
    await client.sendMessage('s', 'normal', 'normal-id')
    await client.sendMessage('s', 'queue', 'queue-id', undefined, undefined, 'queue')
    await client.sendMessage('s', 'steer', 'steer-id', undefined, undefined, 'steer')
    await client.sendMessage('s', 'scheduled', 'scheduled-id', undefined, Date.now() + 60_000)
    expect(sends).toMatchObject([
      { deliveryMode: 'default', localId: 'normal-id' },
      { deliveryMode: 'queue' },
      { deliveryMode: 'steer' },
      { deliveryMode: 'queue' },
    ])
    expect(settingsReads).toBe(1)
    expect(sends.every((body) => SendMessageRequestSchema.safeParse(body).success)).toBe(true)
  })

  it.each([{}, { followUpDefault: null }, { followUpDefault: 'automatic' }])(
    'queues when the Hub does not advertise a valid default: %j',
    async (value) => {
      settings = value
      await new ApiClient('').sendMessage('s', 'legacy', 'id')
      expect(sends).toMatchObject([{ deliveryMode: 'queue' }])
    },
  )

  it('keeps old Hubs usable when the settings route is missing', async () => {
    settingsStatus = 404
    await new ApiClient('').sendMessage('s', 'legacy', 'id')
    expect(sends).toMatchObject([{ deliveryMode: 'queue' }])
  })

  it('retries failed discovery without replaying a send or sharing support across clients', async () => {
    const client = new ApiClient('')
    failSettings = true
    await client.sendMessage('s', 'offline settings', 'first')
    failSettings = false
    await client.sendMessage('s', 'recovered settings', 'second')
    settings = {}
    await new ApiClient('').sendMessage('s', 'different account', 'third')
    expect(sends).toMatchObject([
      { localId: 'first', deliveryMode: 'queue' },
      { localId: 'second', deliveryMode: 'default' },
      { localId: 'third', deliveryMode: 'queue' },
    ])
    expect(settingsReads).toBe(3)
  })

  it('resolves the wire mode before recording an uncertain send and preserves legacy receipts', async () => {
    const client = new ApiClient('')
    const receipt = {
      localId: 'durable-id',
      text: 'keep me',
      createdAt: 1234,
      status: 'unconfirmed' as const,
      deliveryMode: await client.resolveSendDeliveryMode(),
    }
    storeAttempt('hub:alice', 's', receipt)
    expect(loadAttempt('hub:alice', 's')).toEqual(receipt)
    expect(loadAttempt('hub:bob', 's')).toBeNull()
    storeAttempt('old-hub', 's', { localId: 'old', text: 'old receipt', createdAt: 1, status: 'unconfirmed' })
    expect(loadAttempt('old-hub', 's')).toMatchObject({ localId: 'old', text: 'old receipt' })
  })
})
