import { database } from '../db/database'
import { isDemo } from '../demo/demoMode'
import type { Outfit, PlannedOutfit } from '../types/domain'
import { localDay } from './wardrobeStats'
import { logWear } from './wearLog'

/** Where the one plan «para mañana» was kept before plans had their own table. */
const LEGACY_PLAN_KEY = 'molt-planned-outfit'

const sameGarments = (a: string[], b: string[]) => [...a].sort().join('|') === [...b].sort().join('|')

/** The stored outfit with these garments, or a new record for them (stored), so a plan always points to one. */
async function outfitFor(garmentIds: string[]): Promise<Outfit> {
  const known = (await database.outfits.toArray()).find((outfit) => sameGarments(outfit.garmentIds, garmentIds))
  if (known) return known
  const outfit: Outfit = { id: crypto.randomUUID(), garmentIds, occasion: 'Diario', kind: 'generated', score: 0, createdAt: new Date().toISOString(), favorite: false }
  await database.outfits.add(outfit)
  return outfit
}

/** The plan once kept in this browser's storage, moved to the database (the example wardrobe never had one). */
async function moveLegacyPlan() {
  if (isDemo()) return
  let stored: string | null
  try {
    stored = localStorage.getItem(LEGACY_PLAN_KEY)
  } catch {
    return
  }
  if (!stored) return
  try {
    const plan = JSON.parse(stored) as { day?: unknown; garmentIds?: unknown }
    if (typeof plan.day === 'string' && Array.isArray(plan.garmentIds) && plan.day >= localDay() && !await database.plannedOutfits.where('day').equals(plan.day).count()) {
      const garmentIds = plan.garmentIds.filter((id): id is string => typeof id === 'string')
      const outfit = await outfitFor(garmentIds)
      await database.plannedOutfits.add({ id: crypto.randomUUID(), day: plan.day, outfitId: outfit.id, garmentIds, createdAt: new Date().toISOString() })
    }
  } catch {
    // An unreadable plan is simply dropped.
  }
  try {
    localStorage.removeItem(LEGACY_PLAN_KEY)
  } catch {
    // Read again next time, and skipped then because its day already has a plan.
  }
}

/** The plans from today on, by day; those for days already gone are forgotten. */
export async function loadPlans(today = localDay()): Promise<PlannedOutfit[]> {
  await database.open()
  await moveLegacyPlan()
  await database.plannedOutfits.where('day').below(today).delete()
  return database.plannedOutfits.orderBy('day').toArray()
}

/** Plans an outfit for a day: the one plan of that day, replacing another. The outfit is kept so the plan points to it. */
export async function planOutfit(outfit: Outfit, day: string) {
  await database.transaction('rw', database.outfits, database.plannedOutfits, async () => {
    if (!await database.outfits.get(outfit.id)) await database.outfits.put(outfit)
    await database.plannedOutfits.where('day').equals(day).delete()
    await database.plannedOutfits.add({ id: crypto.randomUUID(), day, outfitId: outfit.id, garmentIds: [...outfit.garmentIds], createdAt: new Date().toISOString() })
  })
}

export async function removePlan(plan: Pick<PlannedOutfit, 'id'>) {
  await database.plannedOutfits.delete(plan.id)
}

/**
 * «Me lo pongo» on a day: today or a day gone, it is recorded as worn (and that day's plan is done); a coming day, it
 * is planned, and counts only once confirmed on its day.
 */
export async function wearOn(outfit: Outfit, day: string, today = localDay()) {
  if (day > today) return planOutfit(outfit, day)
  await logWear(outfit, day)
  await database.plannedOutfits.where('day').equals(day).delete()
}

/** The outfit a plan points to, as stored, or again from its garments if it was deleted meanwhile. */
export async function plannedOutfitRecord(plan: PlannedOutfit): Promise<Outfit> {
  return (await database.outfits.get(plan.outfitId)) ?? outfitFor(plan.garmentIds)
}
