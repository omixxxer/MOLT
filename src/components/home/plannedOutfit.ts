import { isDemo } from '../../demo/demoMode'
import { localDay } from '../../stats/wardrobeStats'

/**
 * The outfit prepared the evening before for a coming day. It is a plan, not a wearing: nothing is counted until it is
 * worn on its day, and a plan for a day already gone is forgotten. Kept in this browser only, like the city.
 */
const PLANNED_KEY = 'molt-planned-outfit'

export interface PlannedOutfit {
  day: string
  garmentIds: string[]
}

export function readPlannedOutfit(today = localDay()): PlannedOutfit | undefined {
  // The example's garments are not the real wardrobe's: its plans last while the page is open.
  if (isDemo()) return undefined
  try {
    const stored = localStorage.getItem(PLANNED_KEY)
    const plan = stored ? JSON.parse(stored) as PlannedOutfit : undefined
    if (!plan || typeof plan.day !== 'string' || !Array.isArray(plan.garmentIds)) return undefined
    if (plan.day < today) {
      localStorage.removeItem(PLANNED_KEY)
      return undefined
    }
    return plan
  } catch {
    return undefined
  }
}

export function savePlannedOutfit(plan: PlannedOutfit | undefined) {
  if (isDemo()) return
  try {
    if (plan) localStorage.setItem(PLANNED_KEY, JSON.stringify(plan))
    else localStorage.removeItem(PLANNED_KEY)
  } catch {
    // Without storage the plan lasts while the page is open.
  }
}
