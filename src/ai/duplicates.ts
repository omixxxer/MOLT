import type { Garment } from '../types/domain'

// «¿Ya la tienes?»: a garment being added that may already be in the wardrobe. Whole-photo similarity cannot tell
// garments apart (batchGrouping.ts: two hoodies shot the same way score 0.95), so the match is on what the garment
// is: the same type and colour, and nothing that contradicts it (another brand, size or pattern). When both have a
// cut-out, the colours of the cut-outs are compared too. The user decides: it is a notice, never a block.

/** What is known of the garment being added. */
export interface DuplicateQuery {
  category: string
  subcategory: string
  colors: string[]
  pattern?: string
  brand?: string
  size?: string
}

export interface PossibleDuplicate {
  garment: Garment
  /** Higher is more alike; only to order them. */
  score: number
}

/** At most this many are shown: more would be a list of the wardrobe, not a warning. */
export const MAX_DUPLICATES = 3

const plain = (value: string | undefined) => (value ?? '').trim().toLocaleLowerCase('es').normalize('NFD').replace(/[̀-ͯ]/g, '')
/** «Levi's», «LEVIS» and «levi’s» are one brand. */
const brandKey = (value: string | undefined) => plain(value).replace(/[^a-z0-9]/g, '')
const sizeKey = (value: string | undefined) => plain(value).replace(/\s+/g, '')

/** Both known and different: then they are not the same garment. */
function differ(left: string, right: string) {
  return Boolean(left && right && left !== right)
}

/**
 * How alike a garment (of the wardrobe, or another of the same batch) is to the one being added, or undefined when it cannot be the same one: another
 * category or subcategory, no main colour in common, or another brand, size or pattern.
 */
export function duplicateScore(query: DuplicateQuery, garment: DuplicateQuery): number | undefined {
  if (garment.category !== query.category) return undefined
  const subcategory = plain(query.subcategory)
  if (!subcategory || plain(garment.subcategory) !== subcategory) return undefined
  // The main colours (the first two): a third one is often a detail or what the cut-out left.
  const mine = query.colors.slice(0, 2).map(plain)
  const theirs = garment.colors.slice(0, 2).map(plain)
  const shared = mine.filter((color) => theirs.includes(color)).length
  if (!shared) return undefined
  if (differ(brandKey(query.brand), brandKey(garment.brand))) return undefined
  if (differ(sizeKey(query.size), sizeKey(garment.size))) return undefined
  if (differ(plain(query.pattern), plain(garment.pattern))) return undefined
  const same = (left: string, right: string) => Boolean(left && left === right)
  return shared
    + (mine.length === theirs.length && shared === mine.length ? 1 : 0)
    + (same(brandKey(query.brand), brandKey(garment.brand)) ? 2 : 0)
    + (same(sizeKey(query.size), sizeKey(garment.size)) ? 1 : 0)
    + (same(plain(query.pattern), plain(garment.pattern)) ? 0.5 : 0)
}

/** The garments of the wardrobe that may be this one, most alike first. */
export function possibleDuplicates(query: DuplicateQuery, wardrobe: Garment[], dismissed: ReadonlySet<string> = new Set()): PossibleDuplicate[] {
  return wardrobe
    .filter((garment) => !dismissed.has(garment.id))
    .map((garment) => ({ garment, score: duplicateScore(query, garment) }))
    .filter((entry): entry is PossibleDuplicate => entry.score !== undefined)
    .sort((left, right) => right.score - left.score || right.garment.updatedAt.localeCompare(left.garment.updatedAt))
}

// Colour of a cut-out: a histogram of its opaque pixels, in hue (12) × lightness (3) for colours and lightness (4)
// for greys, so a photo taken in other light still falls in nearby bins.
const HUES = 12
const LEVELS = 3
const GREYS = 4
export const HISTOGRAM_BINS = HUES * LEVELS + GREYS

/** The colour histogram (summing 1) of the pixels whose alpha is at least half; undefined when there are none. */
export function colorHistogram(rgba: ArrayLike<number>): Float32Array | undefined {
  const bins = new Float32Array(HISTOGRAM_BINS)
  let count = 0
  for (let index = 0; index + 3 < rgba.length; index += 4) {
    if (rgba[index + 3]! < 128) continue
    const red = rgba[index]! / 255
    const green = rgba[index + 1]! / 255
    const blue = rgba[index + 2]! / 255
    const maximum = Math.max(red, green, blue)
    const minimum = Math.min(red, green, blue)
    const chroma = maximum - minimum
    const lightness = (maximum + minimum) / 2
    let bin: number
    if (chroma < 0.12 || lightness < 0.1) {
      bin = HUES * LEVELS + Math.min(GREYS - 1, Math.floor(lightness * GREYS))
    } else {
      const hue = maximum === red ? ((green - blue) / chroma + 6) % 6 : maximum === green ? (blue - red) / chroma + 2 : (red - green) / chroma + 4
      bin = Math.min(HUES - 1, Math.floor(hue / 6 * HUES)) * LEVELS + Math.min(LEVELS - 1, Math.floor(lightness * LEVELS))
    }
    bins[bin] = bins[bin]! + 1
    count += 1
  }
  if (!count) return undefined
  for (let bin = 0; bin < bins.length; bin += 1) bins[bin] = bins[bin]! / count
  return bins
}

/** Histogram intersection: 1 the same colours in the same amounts, 0 nothing in common. */
export function histogramSimilarity(left: Float32Array, right: Float32Array): number {
  let total = 0
  for (let bin = 0; bin < left.length; bin += 1) total += Math.min(left[bin]!, right[bin] ?? 0)
  return total
}

/** Below this the two cut-outs do not look alike, whatever their fields say. */
export const MIN_CUTOUT_SIMILARITY = 0.4
