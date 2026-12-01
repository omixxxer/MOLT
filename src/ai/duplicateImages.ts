import { garmentRepository } from '../db/garmentRepository'
import type { Garment } from '../types/domain'
import { colorHistogram, histogramSimilarity, MAX_DUPLICATES, MIN_CUTOUT_SIMILARITY, type PossibleDuplicate } from './duplicates'

// The browser half of duplicates.ts: the colour histogram of a cut-out, read from the image.

const SIDE = 64

/** Colour histogram of a cut-out (transparent background); undefined when it cannot be read or is all background. */
export async function cutoutHistogram(image: Blob): Promise<Float32Array | undefined> {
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
      return colorHistogram(context.getImageData(0, 0, width, height).data)
    } finally {
      bitmap.close()
    }
  } catch {
    return undefined
  }
}

// The wardrobe's thumbnails are read once per version of the garment.
const histograms = new Map<string, Promise<Float32Array | undefined>>()

function garmentHistogram(garment: Garment, thumbnails: Map<string, Blob>): Promise<Float32Array | undefined> {
  const key = `${garment.id}@${garment.updatedAt}`
  let histogram = histograms.get(key)
  if (!histogram) {
    const thumbnail = thumbnails.get(garment.id)
    histogram = thumbnail ? cutoutHistogram(thumbnail) : Promise.resolve(undefined)
    histograms.set(key, histogram)
  }
  return histogram
}

/**
 * The candidates whose cut-out does not look like the new one are dropped, and the rest are ordered by how alike they
 * look as well. Without a cut-out on either side the fields alone decide. At most MAX_DUPLICATES.
 */
export async function compareCutouts(cutout: Blob | undefined, candidates: PossibleDuplicate[]): Promise<PossibleDuplicate[]> {
  const mine = cutout ? await histogramOf(cutout) : undefined
  const withCutout = candidates.filter((entry) => entry.garment.hasCutout)
  if (!mine || !withCutout.length) return candidates.slice(0, MAX_DUPLICATES)
  const missing = withCutout.filter((entry) => !histograms.has(`${entry.garment.id}@${entry.garment.updatedAt}`)).map((entry) => entry.garment.id)
  const thumbnails = missing.length ? await garmentRepository.thumbnails(missing).catch(() => new Map<string, Blob>()) : new Map<string, Blob>()
  const compared = await Promise.all(candidates.map(async (entry) => {
    const theirs = entry.garment.hasCutout ? await garmentHistogram(entry.garment, thumbnails) : undefined
    if (!theirs) return entry
    const similarity = histogramSimilarity(mine, theirs)
    return similarity < MIN_CUTOUT_SIMILARITY ? undefined : { ...entry, score: entry.score + similarity * 3 }
  }))
  return compared
    .filter((entry): entry is PossibleDuplicate => Boolean(entry))
    .sort((left, right) => right.score - left.score)
    .slice(0, MAX_DUPLICATES)
}

// Cut-outs not yet saved (the cards of «Varias prendas»), read once each.
const blobHistograms = new WeakMap<Blob, Promise<Float32Array | undefined>>()

function histogramOf(image: Blob) {
  let histogram = blobHistograms.get(image)
  if (!histogram) {
    histogram = cutoutHistogram(image)
    blobHistograms.set(image, histogram)
  }
  return histogram
}

/**
 * Whether two cut-outs could be the same garment by their colours: false only when both can be read and they do not
 * look alike; with one missing, the fields alone decide.
 */
export async function cutoutsMayMatch(left: Blob | undefined, right: Blob | undefined): Promise<boolean> {
  if (!left || !right) return true
  const [mine, theirs] = await Promise.all([histogramOf(left), histogramOf(right)])
  return !mine || !theirs || histogramSimilarity(mine, theirs) >= MIN_CUTOUT_SIMILARITY
}
