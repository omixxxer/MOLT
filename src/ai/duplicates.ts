import type { Garment } from '../types/domain'

// «¿Ya la tienes?»: a garment being added that may already be in the wardrobe. Whole-photo similarity cannot tell
// garments apart (batchGrouping.ts: two hoodies shot the same way score 0.95), so the match is on what the garment
// is: the same type and colour, and nothing that contradicts it (another brand, size or composition). When both
// have a cut-out, the colours of the cut-outs are compared too, and what the garment model sees in them (its
// fingerprint), which tells apart garments whose fields all agree. The user decides: it is a notice, never a block.
// Measured with bench/duplicates.html?wardrobe on 41 garments of the user (01-12-2026), see docs/funcionalidades.md.

/** What is known of the garment being added. */
export interface DuplicateQuery {
  category: string
  subcategory: string
  colors: string[]
  pattern?: string
  brand?: string
  size?: string
  /** «95 % algodón, 5 % elastano», as read on the label or typed. */
  composition?: string
  /**
   * The other types the model found likely («¿No es esto?»), of any category, while the type is still its
   * suggestion: a garment of one of them may be this one, if everything else agrees and the cut-outs look much alike.
   */
  alternatives?: Array<{ category: string; subcategory: string }>
}

export interface PossibleDuplicate {
  garment: Garment
  /** Higher is more alike; only to order them. */
  score: number
  /**
   * A doubtful match, that only a close look at both cut-outs can keep (compareCutouts): the colour names share
   * nothing (a dark grey read as black once and as grey the next), or the type is one of the alternatives.
   */
  needsCutout?: boolean
}

/** At most this many are shown: more would be a list of the wardrobe, not a warning. */
export const MAX_DUPLICATES = 3

const plain = (value: string | undefined) => (value ?? '').trim().toLocaleLowerCase('es').normalize('NFD').replace(/[̀-ͯ]/g, '')
/** «Levi's», «LEVIS» and «levi’s» are one brand. */
const brandKey = (value: string | undefined) => plain(value).replace(/[^a-z0-9]/g, '')
const sizeKey = (value: string | undefined) => plain(value).replace(/\s+/g, '')

/**
 * A composition as fibres and percentages in a fixed order («algodon:95|elastano:5»), whatever the order or the
 * spacing it was written with; empty unless it adds up to about 100 % (free text, or a label read in part).
 */
export function compositionKey(value: string | undefined): string {
  const parts = new Map<string, number>()
  for (const match of plain(value).matchAll(/(\d{1,3})\s*%\s*([a-z]{3,})|([a-z]{3,})\s*(\d{1,3})\s*%/g)) {
    const fibre = match[2] ?? match[3]!
    if (!parts.has(fibre)) parts.set(fibre, Number(match[1] ?? match[4]))
  }
  const total = [...parts.values()].reduce((sum, percent) => sum + percent, 0)
  if (total < 95 || total > 100) return ''
  return [...parts.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([fibre, percent]) => `${fibre}:${percent}`).join('|')
}

/** Whether `other` is among the alternatives of `query`. */
function amongAlternatives(query: DuplicateQuery, other: DuplicateQuery) {
  return (query.alternatives ?? []).some((entry) => entry.category === other.category && plain(entry.subcategory) === plain(other.subcategory))
}

/** Both known and different: then they are not the same garment. */
function differ(left: string, right: string) {
  return Boolean(left && right && left !== right)
}

/**
 * How alike a garment (of the wardrobe, or another of the same batch) is to the one being added, or undefined when it
 * cannot be the same one: another type (unless the model found it likely too), another brand, size or composition.
 * Three things are doubts, not proof: an alternative type, no main colour name in common, and another pattern (the
 * model read the same garment as «Liso» once and «Otro estampado» the next in 2 of 41 garments, but ruling nothing
 * out on it gave 8 of the 15 false alarms the user marked). With one doubt only two cut-outs much alike keep the
 * match (`needsCutout`); two doubts are too many.
 */
export function matchDuplicate(query: DuplicateQuery, garment: DuplicateQuery): Omit<PossibleDuplicate, 'garment'> | undefined {
  const subcategory = plain(query.subcategory)
  const theirType = plain(garment.subcategory)
  if (!subcategory || !theirType) return undefined
  const alternative = garment.category !== query.category || theirType !== subcategory
  if (alternative && !amongAlternatives(query, garment) && !amongAlternatives(garment, query)) return undefined
  if (differ(brandKey(query.brand), brandKey(garment.brand))) return undefined
  if (differ(sizeKey(query.size), sizeKey(garment.size))) return undefined
  if (differ(compositionKey(query.composition), compositionKey(garment.composition))) return undefined
  // The main colours (the first two): a third one is often a detail or what the cut-out left.
  const mine = query.colors.slice(0, 2).map(plain)
  const theirs = garment.colors.slice(0, 2).map(plain)
  const shared = mine.filter((color) => theirs.includes(color)).length
  if (!shared && (!mine.length || !theirs.length)) return undefined
  const otherPattern = differ(plain(query.pattern), plain(garment.pattern))
  const doubts = (alternative ? 1 : 0) + (shared ? 0 : 1) + (otherPattern ? 1 : 0)
  if (doubts > 1) return undefined
  const same = (left: string, right: string) => Boolean(left && left === right)
  const score = shared
    + (shared && mine.length === theirs.length && shared === mine.length ? 1 : 0)
    + (same(brandKey(query.brand), brandKey(garment.brand)) ? 2 : 0)
    + (same(sizeKey(query.size), sizeKey(garment.size)) ? 1 : 0)
    + (same(plain(query.pattern), plain(garment.pattern)) ? 0.5 : otherPattern ? -0.5 : 0)
    // The same fibres in the same amounts is rare between two garments.
    + (same(compositionKey(query.composition), compositionKey(garment.composition)) ? 2 : 0)
    - (alternative ? 1 : 0)
  return doubts ? { score, needsCutout: true } : { score }
}

/** The score of matchDuplicate, or undefined when it cannot be the same garment or only the cut-outs could say. */
export function duplicateScore(query: DuplicateQuery, garment: DuplicateQuery): number | undefined {
  const match = matchDuplicate(query, garment)
  return match && !match.needsCutout ? match.score : undefined
}

/** A garment of the wardrobe as a query: with the alternatives its analysis found, if its type is still the suggested one. */
export function wardrobeQuery(garment: Garment): DuplicateQuery {
  const suggestions = garment.analysis?.suggestions
  const alternatives = suggestions && plain(suggestions.subcategory) === plain(garment.subcategory)
    ? (suggestions.alternatives ?? []).filter((entry) => entry.subcategory)
    : []
  return alternatives.length ? { ...garment, alternatives } : garment
}

/** The garments of the wardrobe that may be this one, most alike first (those that need the cut-outs included). */
export function possibleDuplicates(query: DuplicateQuery, wardrobe: Garment[], dismissed: ReadonlySet<string> = new Set()): PossibleDuplicate[] {
  return wardrobe
    .filter((garment) => !dismissed.has(garment.id))
    .flatMap((garment) => {
      const match = matchDuplicate(query, wardrobeQuery(garment))
      return match ? [{ garment, ...match }] : []
    })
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

/** The mean colour of the opaque pixels in CIELAB (D65), [L, a, b]; undefined when there are none. */
export function meanLab(rgba: ArrayLike<number>): [number, number, number] | undefined {
  const linear = (value: number) => {
    const channel = value / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  }
  const f = (value: number) => value > 0.008856 ? Math.cbrt(value) : 7.787 * value + 16 / 116
  let count = 0
  let lightness = 0
  let greenRed = 0
  let blueYellow = 0
  for (let index = 0; index + 3 < rgba.length; index += 4) {
    if (rgba[index + 3]! < 128) continue
    const red = linear(rgba[index]!)
    const green = linear(rgba[index + 1]!)
    const blue = linear(rgba[index + 2]!)
    const x = f((0.4124 * red + 0.3576 * green + 0.1805 * blue) / 0.95047)
    const y = f(0.2126 * red + 0.7152 * green + 0.0722 * blue)
    const z = f((0.0193 * red + 0.1192 * green + 0.9505 * blue) / 1.08883)
    lightness += 116 * y - 16
    greenRed += 500 * (x - y)
    blueYellow += 200 * (y - z)
    count += 1
  }
  return count ? [lightness / count, greenRed / count, blueYellow / count] : undefined
}

/** Distance between two mean colours, with lightness at half weight: a photo in other light changes it most. */
export function labDistance(left: [number, number, number], right: [number, number, number]): number {
  return Math.hypot((left[0] - right[0]) / 2, left[1] - right[1], left[2] - right[2])
}

/** What a cut-out's colours are, for comparing it. */
export interface CutoutColors {
  histogram: Float32Array
  lab: [number, number, number]
}

/** A cut-out as compared: its colours and, when the garment model is loaded, its fingerprint (length 1). */
export interface CutoutLook extends CutoutColors {
  fingerprint?: Float32Array
}

/** Cosine similarity of two fingerprints of length 1: 1 the same, around 0.25 two garments of the wardrobe at random. */
export function fingerprintSimilarity(left: Float32Array, right: Float32Array): number {
  let total = 0
  for (let index = 0; index < Math.min(left.length, right.length); index += 1) total += left[index]! * right[index]!
  return total
}

/**
 * Two cut-outs whose fingerprints are less alike than this are not the same garment, even if every field and the
 * colours agree. Measured on the user's wardrobe (02-12-2026): the 2 garments saved twice are 0.954 and 0.916; the
 * 7 false alarms of the colours (tracksuit trousers of one brand, black shoes, white T-shirts), 0.889 at most.
 */
export const SAME_FINGERPRINT = 0.9

/** Below this the two cut-outs do not look alike, whatever their fields say. */
export const MIN_CUTOUT_SIMILARITY = 0.4

/**
 * Two cut-outs whose colour names share nothing must look much alike to be the same garment. Measured on the example
 * cut-outs, the dark grey and the black jumpers are 0.59 and 8.5 apart: not kept.
 */
export const CLOSE_CUTOUT_SIMILARITY = 0.7
export const CLOSE_CUTOUT_DISTANCE = 6

export interface CutoutComparison {
  agree: boolean
  /** How alike the colours are, 0 to 1. */
  similarity: number
  /** How alike the fingerprints are, when both have one. */
  fingerprint?: number
}

/**
 * Whether two cut-outs may be the same garment, and how alike they are; `close` when the colour names did not agree.
 * The colours must agree, and the fingerprints too when both have one.
 */
export function cutoutsAgree(left: CutoutLook, right: CutoutLook, close = false): CutoutComparison {
  const similarity = histogramSimilarity(left.histogram, right.histogram)
  const colorsAgree = close
    ? similarity >= CLOSE_CUTOUT_SIMILARITY && labDistance(left.lab, right.lab) <= CLOSE_CUTOUT_DISTANCE
    : similarity >= MIN_CUTOUT_SIMILARITY
  if (!left.fingerprint || !right.fingerprint) return { agree: colorsAgree, similarity }
  const fingerprint = fingerprintSimilarity(left.fingerprint, right.fingerprint)
  return { agree: colorsAgree && fingerprint >= SAME_FINGERPRINT, similarity, fingerprint }
}

/** What two cut-outs that agree add to a candidate's score, to order the candidates. */
export function cutoutScore(comparison: CutoutComparison): number {
  return comparison.similarity * 3 + (comparison.fingerprint ?? 0) * 3
}
