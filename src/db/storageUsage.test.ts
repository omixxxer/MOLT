import { afterEach, describe, expect, it, vi } from 'vitest'
import { database } from './database'
import { formatBytes, storageUsage } from './storageUsage'

afterEach(async () => {
  vi.unstubAllGlobals()
  await Promise.all([database.garments.clear(), database.outfits.clear()])
})

describe('storageUsage', () => {
  it('says how much is used, of how much, whether it is protected, and what is kept', async () => {
    vi.stubGlobal('navigator', { storage: { estimate: async () => ({ usage: 312_000_000, quota: 2_000_000_000 }), persisted: async () => true } })
    await database.outfits.add({ id: 'o', garmentIds: [], occasion: 'Diario', score: 80, createdAt: '2026-01-02T00:00:00.000Z', favorite: true })

    expect(await storageUsage()).toEqual({ used: 312_000_000, quota: 2_000_000_000, persisted: true, garments: 0, photos: 0, outfits: 1, trips: 0 })
  })

  it('still counts what is kept where the browser does not say how much space it takes', async () => {
    vi.stubGlobal('navigator', {})
    const usage = await storageUsage()
    expect(usage.used).toBeUndefined()
    expect(usage.persisted).toBeUndefined()
    expect(usage.garments).toBe(0)
  })
})

describe('formatBytes', () => {
  it('reads as people say it', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(312_400_000)).toBe('312 MB')
    expect(formatBytes(4_560_000)).toBe('4,6 MB')
    expect(formatBytes(1_400_000_000)).toBe('1,4 GB')
  })
})