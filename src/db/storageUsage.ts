import { database } from './database'

export interface StorageUsage {
  /** Bytes the browser counts for Molt, and how far it may go; undefined where it does not say. */
  used?: number
  quota?: number
  /** Whether the browser has promised not to delete it when space is short. */
  persisted?: boolean
  garments: number
  photos: number
  outfits: number
  trips: number
}

/** How much of the device Molt takes, and what it keeps there. */
export async function storageUsage(): Promise<StorageUsage> {
  const [garments, photos, outfits, trips] = await Promise.all([
    database.garments.count(),
    database.garmentPhotos.count(),
    database.outfits.count(),
    database.trips.count()
  ])
  const storage = typeof navigator === 'undefined' ? undefined : navigator.storage
  let used: number | undefined
  let quota: number | undefined
  let persisted: boolean | undefined
  try {
    const estimate = await storage?.estimate?.()
    used = estimate?.usage
    quota = estimate?.quota
  } catch {
    // Some browsers do not say: the counts are still shown.
  }
  try {
    persisted = await storage?.persisted?.()
  } catch {
    persisted = undefined
  }
  return { used, quota, persisted, garments, photos, outfits, trips }
}

/** «312 MB», «1,4 GB». */
export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000
    unit += 1
  }
  const digits = unit >= 3 || (unit > 0 && value < 10) ? 1 : 0
  return `${new Intl.NumberFormat('es', { maximumFractionDigits: digits }).format(value)} ${units[unit]}`
}