import type { Garment } from '../types/domain'
import { outfitKey } from './outfitGenerator'

/** The combinations (outfitKey) passed over with «Otras ideas» in Inicio, by the day they were proposed for. */
export type SeenIdeas = Record<string, string[]>

/** A convenience of this browser only: without storage, the first ideas come back on opening Inicio again. */
const SEEN_KEY = 'molt-seen-ideas'

/** The keys an idea is skipped by: its own and, with jewellery, the same clothes without it, which are no other idea. */
export function ideaKeys(garments: Garment[]): string[] {
  return [...new Set([outfitKey(garments), outfitKey(garments.filter((garment) => garment.role !== 'Joya'))])]
}

export function loadSeenIdeas(): SeenIdeas {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}')
    if (!stored || typeof stored !== 'object') return {}
    return Object.fromEntries(Object.entries(stored).filter(([, keys]) => Array.isArray(keys) && keys.every((key) => typeof key === 'string')))
  } catch {
    return {}
  }
}

/** Keeps them from `today` on: those of days gone are forgotten. */
export function saveSeenIdeas(seen: SeenIdeas, today: string) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(Object.fromEntries(Object.entries(seen).filter(([day]) => day >= today))))
  } catch {
    // Without storage they last while Inicio is open.
  }
}
