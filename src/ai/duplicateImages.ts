import { garmentRepository } from '../db/garmentRepository'
import type { Garment } from '../types/domain'
import { garmentFingerprint } from './clothingAnalyzer'
import { colorHistogram, cutoutsAgree, cutoutScore, MAX_DUPLICATES, meanLab, type CutoutColors, type CutoutComparison, type CutoutLook, type PossibleDuplicate } from './duplicates'

// The browser half of duplicates.ts: the colours and the fingerprint of a cut-out, read from the image.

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

// Each image is read once: the colours always, the fingerprint once the garment model is loaded (until then it is
// asked again each time, as an analysis may have loaded it since). The wardrobe's thumbnails are fetched once per
// version of the garment.
const colors = new WeakMap<Blob, Promise<CutoutColors | undefined>>()
const fingerprints = new WeakMap<Blob, Promise<Float32Array | undefined>>()
const thumbnails = new Map<string, Promise<Blob | undefined>>()
const garmentKey = (garment: Garment) => `${garment.id}@${garment.updatedAt}`

function colorsOf(image: Blob) {
  let found = colors.get(image)
  if (!found) {
    found = cutoutColorsOf(image)
    colors.set(image, found)
  }
  return found
}

function fingerprintOf(image: Blob) {
  let found = fingerprints.get(image)
  if (!found) {
    found = garmentFingerprint(image)
    fingerprints.set(image, found)
    void found.then((fingerprint) => { if (!fingerprint) fingerprints.delete(image) })
  }
  return found
}

async function lookOf(image: Blob): Promise<CutoutLook | undefined> {
  const [found, fingerprint] = await Promise.all([colorsOf(image), fingerprintOf(image)])
  return found && (fingerprint ? { ...found, fingerprint } : found)
}

/** The thumbnails (cut-outs) of these garments, fetched together for those not fetched yet. */
async function thumbnailsOf(garments: Garment[]): Promise<Map<string, Blob | undefined>> {
  const missing = garments.filter((garment) => !thumbnails.has(garmentKey(garment)))
  if (missing.length) {
    const fetched = garmentRepository.thumbnails(missing.map((garment) => garment.id)).catch(() => new Map<string, Blob>())
    for (const garment of missing) {
      const thumbnail = fetched.then((found) => found.get(garment.id))
      thumbnails.set(garmentKey(garment), thumbnail)
      // A failed read is tried again next time.
      void thumbnail.then((found) => { if (!found) thumbnails.delete(garmentKey(garment)) })
    }
  }
  return new Map(await Promise.all(garments.map(async (garment) => [garment.id, await thumbnails.get(garmentKey(garment))] as const)))
}

/**
 * The candidates whose cut-out does not look like the new one are dropped, and the rest are ordered by how alike they
 * look as well. Without a cut-out on either side the fields alone decide, and those whose colour names disagree
 * (`needsCutout`) are dropped: only two cut-outs much alike keep them. At most MAX_DUPLICATES.
 */
export async function compareCutouts(cutout: Blob | undefined, candidates: PossibleDuplicate[]): Promise<PossibleDuplicate[]> {
  const mine = cutout ? await lookOf(cutout) : undefined
  const withCutout = candidates.filter((entry) => entry.garment.hasCutout).map((entry) => entry.garment)
  if (!mine || !withCutout.length) return candidates.filter((entry) => !entry.needsCutout).slice(0, MAX_DUPLICATES)
  const images = await thumbnailsOf(withCutout)
  const compared = await Promise.all(candidates.map(async (entry) => {
    const image = entry.garment.hasCutout ? images.get(entry.garment.id) : undefined
    const theirs = image ? await lookOf(image) : undefined
    if (!theirs) return entry.needsCutout ? undefined : entry
    const comparison = cutoutsAgree(mine, theirs, entry.needsCutout)
    return comparison.agree ? { ...entry, score: entry.score + cutoutScore(comparison) } : undefined
  }))
  return compared
    .filter((entry): entry is PossibleDuplicate => Boolean(entry))
    .sort((left, right) => right.score - left.score)
    .slice(0, MAX_DUPLICATES)
}

/**
 * Whether two cut-outs could be the same garment by their colours and fingerprints, and how alike they are (0 when
 * unknown). Without one of them, only garments whose colour names agree (not `close`) are kept.
 */
export async function compareTwoCutouts(left: Blob | undefined, right: Blob | undefined, close = false): Promise<CutoutComparison> {
  const [mine, theirs] = await Promise.all([left ? lookOf(left) : undefined, right ? lookOf(right) : undefined])
  if (!mine || !theirs) return { agree: !close, similarity: 0 }
  return cutoutsAgree(mine, theirs, close)
}
