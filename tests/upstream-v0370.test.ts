import { describe, expect, it } from 'vitest'
import { MachineHealthSchema, MetadataSchema } from '@hapi/protocol/schemas'
import { toSessionSummaryMetadata } from '@hapi/protocol'

describe('v0.37.0 session and machine metadata', () => {
  it('accepts bounded disk readings without accepting unknown health fields', () => {
    const health = {
      collectedAt: 1800000000000,
      cpuPercent: 24,
      cpuCount: 6,
      load1m: 0.6,
      diskTotalBytes: 200 * 1024 ** 3,
      diskUsedBytes: 150 * 1024 ** 3,
      diskAvailableBytes: 40 * 1024 ** 3,
    }
    expect(MachineHealthSchema.safeParse(health)).toMatchObject({ success: true, data: health })
    expect(MachineHealthSchema.safeParse({ ...health, diskUsedBytes: -1 }).success).toBe(false)
    expect(MachineHealthSchema.safeParse({ ...health, arbitrary: true }).success).toBe(false)
  })

  it('retains the group leader across full-session reads and list projections', () => {
    const metadata = MetadataSchema.parse({ path: '/workspace', host: 'runner', groupLeaderId: 'leader' })
    expect(metadata).toMatchObject({ groupLeaderId: 'leader' })
    expect(toSessionSummaryMetadata(metadata)).toMatchObject({ groupLeaderId: 'leader' })
  })

  it('retains explicit waiting and automatic steering capabilities from the Hub', () => {
    const metadata = MetadataSchema.parse({
      path: '/workspace',
      host: 'runner',
      waiting: { since: 1800000000000, reason: 'CI' },
      capabilities: { automaticSteer: true },
    })
    expect(metadata).toMatchObject({
      waiting: { since: 1800000000000, reason: 'CI' },
      capabilities: { automaticSteer: true },
    })
    expect(MetadataSchema.parse({ ...metadata, waiting: null })).toMatchObject({ waiting: null })
  })
})
