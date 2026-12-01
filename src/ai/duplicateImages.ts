import { garmentRepository } from '../db/garmentRepository'
import type { Garment } from '../types/domain'
import { colorHistogram, cutoutsAgree, MAX_DUPLICATES, meanLab, type CutoutColors, type PossibleDuplicate } from './duplicates'

// The browser half of duplicates.ts: the colours of a cut-out, read from the image.

const SIDE = 64

/** Colour histogram and mean colour of a cut-out (transparent background); undefined when unreadable or all background. */
export async function cutoutColorsOf(image: Blob): Promise<CutoutColors | undefined> {
  try {
    const bitmap = await createImageBitmap(image)
    try {
      const scale = SIDE / Math.max(bitmap.width, bitmap.height)
      const width = Math.max(1, Math.round(bitmap.width * scale))
      const height = Math.max(1, Math.round(bitmap.height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) return undefined
      context.drawImage(bitmap, 0, 0, width, height)
      const { data } = context.getImageData(0, 0, width, height)
      const histogram = colorHistogram(data)
      const lab = meanLab(data)
      return histogram && lab ? { histogram, lab } : undefined
    } finally {
      bitmap.close()
    }
  } catch {
    return undefined
  }
}

// The wardrobe's thumbnails are read once per version of the garment; cut-outs not yet saved (the cards of «Varias
// prendas», the form's), once each.
const byGarment = new Map<string, Promise<CutoutColors | undefined>>()
const byBlob = new WeakMap<Blob, Promise<CutoutColors | undefined>>()
const garmentKey = (garment: Garment) => `${garment.id}@${garment.updatedAt}`

function colorsOf(image: Blob) {
  let colors = byBlob.get(image)
  if (!colors) {
    colors = cutoutColorsOf(image)
    byBlob.set(image, colors)
  }
  return colors
}

function garmentColors(garment: Garment, thumbnails: Map<string, Blob>): Promise<CutoutColors | undefined> {
  let colors = byGarment.get(garmentKey(garment))
  if (!colors) {
    const thumbnail = thumbnails.get(garment.id)
    colors = thumbnail ? cutoutColorsOf(thumbnail) : Promise.resolve(undefined)
    byGarment.set(garmentKey(garment), colors)
  }
  return colors
}

/**
 * The candidates whose cut-out does not look like the new one are dropped, and the rest are ordered by how alike they
 * look as well. Without a cut-out on either side the fields alone decide, and those whose colour names disagree
 * (`needsCutout`) are dropped: only two cut-outs much alike keep them. At most MAX_DUPLICATES.
 */
export async function compareCutouts(cutout: Blob | undefined, candidates: PossibleDuplicate[]): Promise<PossibleDuplicate[]> {
  const mine = cutout ? await colorsOf(cutout) : undefined
  const withCutout = candidates.filter((entry) => entry.garment.hasCutout)
  if (!mine || !withCutout.length) return candidates.filter((entry) => !entry.needsCutout).slice(0, MAX_DUPLICATES)
  const missing = withCutout.filter((entry) => !byGarment.has(garmentKey(entry.garment))).map((entry) => entry.garment.id)
  const thumbnails = missing.length ? await garmentRepository.thumbnails(missing).catch(() => new Map<string, Blob>()) : new Map<string, Blob>()
  const compared = await Promise.all(candidates.map(async (entry) => {
    const theirs = entry.garment.hasCutout ? await garmentColors(entry.garment, thumbnails) : undefined
    if (!theirs) return entry.needsCutout ? undefined : entry
    const { agree, similarity } = cutoutsAgree(mine, theirs, entry.needsCutout)
    return agree ? { ...entry, score: entry.score + similarity * 3 } : undefined
  }))
  return compared
    .filter((entry): entry is PossibleDuplicate => Boolean(entry))
    .sort((left, right) => right.score - left.score)
    .slice(0, MAX_DUPLICATES)
}

/**
 * Whether two cut-outs could be the same garment by their colours, and how alike they are (0 when unknown). Without
 * one of them, only garments whose colour names agree (not `close`) are kept.
 */
export async function compareTwoCutouts(left: Blob | undefined, right: Blob | undefined, close = false): Promise<{ agree: boolean; similarity: number }> {
  const [mine, theirs] = await Promise.all([left ? colorsOf(left) : undefined, right ? colorsOf(right) : undefined])
  if (!mine || !theirs) return { agree: !close, similarity: 0 }
  return cutoutsAgree(mine, theirs, close)
}
